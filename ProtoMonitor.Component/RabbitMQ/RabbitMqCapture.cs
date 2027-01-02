using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ProtoMonitor.Component.Config;
using ProtoMonitor.Component.Proto;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using RabbitMQ.Client.Exceptions;

namespace ProtoMonitor.Component.RabbitMQ
{
    /// <summary>
    /// Receives a copy of the traffic of every exchange in the ICD, and of the exchanges in the settings.
    ///
    /// The monitor only listens. Its queue is exclusive and disappears with the connection, so several
    /// monitors never take messages from each other or from the system. It never declares an exchange: one
    /// that does not exist yet is bound as soon as another program creates it.
    ///
    /// The broker being down must not stop the app, so the connection is retried in the background.
    /// </summary>
    public class RabbitMqCapture : BackgroundService
    {
        private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(5);

        private readonly IConfiguration _configuration;
        private readonly CaptureConfig _capture;
        private readonly IProtoTypeRegistry _registry;
        private readonly CaptureHandler _handler;
        private readonly ILogger<RabbitMqCapture> _logger;

        public RabbitMqCapture(IConfiguration configuration, CaptureConfig capture, IProtoTypeRegistry registry,
            CaptureHandler handler, ILogger<RabbitMqCapture> logger)
        {
            _configuration = configuration;
            _capture = capture;
            _registry = registry;
            _handler = handler;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var factory = new ConnectionFactory
            {
                HostName = _configuration["RABBIT_HOST"] ?? "localhost",
                Port = int.TryParse(_configuration["RABBIT_PORT"], out var port) ? port : 5672,
                UserName = _configuration["RABBIT_USER"] ?? "guest",
                Password = _configuration["RABBIT_PASS"] ?? "guest",
                VirtualHost = _capture.VirtualHost,
                ClientProvidedName = "ProtoMonitor",
                // This class reconnects itself, which also covers a broker that is down at startup.
                AutomaticRecoveryEnabled = false,
            };

            var withoutExchange = _registry.Messages.Where(m => m.Exchange == "").Select(m => m.Name).ToList();
            if (withoutExchange.Count > 0 && _capture.Bindings.Count == 0)
                _logger.LogWarning("The ICD defines no exchange for: {Messages}. They are captured only if their exchange is in the settings, under Capture:Bindings.",
                    string.Join(", ", withoutExchange));

            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await CaptureUntilClosed(factory, stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    return;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("RabbitMQ {Host}:{Port}: {Message} Trying again in {Seconds} s.",
                        factory.HostName, factory.Port, ex.Message, RetryDelay.TotalSeconds);
                }

                await Task.Delay(RetryDelay, stoppingToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            }
        }

        private async Task CaptureUntilClosed(ConnectionFactory factory, CancellationToken stoppingToken)
        {
            await using var connection = await factory.CreateConnectionAsync(stoppingToken);
            await using var channel = await connection.CreateChannelAsync(cancellationToken: stoppingToken);
            var queue = (await channel.QueueDeclareAsync(
                queue: "", durable: false, exclusive: true, autoDelete: true, cancellationToken: stoppingToken)).QueueName;

            var consumer = new AsyncEventingBasicConsumer(channel);
            consumer.ReceivedAsync += (_, e) =>
            {
                // The body is valid only until this method returns, so it is decoded here.
                _handler.Handle(e.Exchange, e.RoutingKey, e.BasicProperties.Type, e.Body);
                return Task.CompletedTask;
            };
            await channel.BasicConsumeAsync(queue, autoAck: true, consumer, stoppingToken);
            _logger.LogInformation("Connected to RabbitMQ {Host}:{Port}", factory.HostName, factory.Port);

            var missing = Bindings();
            var reported = new HashSet<string>();
            while (channel.IsOpen)
            {
                missing = await Bind(connection, queue, missing, reported, stoppingToken);
                await Task.Delay(RetryDelay, stoppingToken);
            }

            throw new InvalidOperationException($"The connection was closed: {channel.CloseReason?.ReplyText}.");
        }

        /// <summary>
        /// exchange -> routing keys. The type of an exchange is not known here. The key # receives everything from a
        /// topic exchange, and the exact keys are for a direct one. RabbitMQ delivers a message only once to a
        /// queue, also if several bindings match.
        /// </summary>
        private Dictionary<string, List<string>> Bindings()
        {
            return _registry.Messages.SelectMany(m => new[] { (m.Exchange, "#"), (m.Exchange, m.RoutingKey) })
                .Concat(_capture.Bindings.Select(b => (b.Exchange, b.RoutingKey ?? "")))
                .Where(b => !string.IsNullOrEmpty(b.Item1))
                .Distinct()
                .GroupBy(b => b.Item1, b => b.Item2)
                .ToDictionary(g => g.Key, g => g.ToList());
        }

        /// <summary>Binds the queue to the exchanges, and returns those that could not be bound.</summary>
        private async Task<Dictionary<string, List<string>>> Bind(IConnection connection, string queue,
            Dictionary<string, List<string>> bindings, HashSet<string> reported, CancellationToken stoppingToken)
        {
            var missing = new Dictionary<string, List<string>>();
            foreach (var (exchange, keys) in bindings)
            {
                try
                {
                    // RabbitMQ closes the channel if the exchange does not exist, so each one gets its own.
                    await using var channel = await connection.CreateChannelAsync(cancellationToken: stoppingToken);
                    foreach (var key in keys)
                        await channel.QueueBindAsync(queue, exchange, key, cancellationToken: stoppingToken);
                    _logger.LogInformation("Capturing exchange {Exchange}", exchange);
                }
                catch (OperationInterruptedException ex) when (connection.IsOpen)
                {
                    missing[exchange] = keys;
                    if (reported.Add(exchange))
                        _logger.LogWarning("Cannot capture exchange {Exchange} yet: {Reason}", exchange, ex.ShutdownReason?.ReplyText);
                }
            }

            return missing;
        }
    }
}
