using System;
using System.Linq;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using ProtoMonitor.Component.Config;
using ProtoMonitor.Component.Proto;
using ProtoMonitor.Component.Stats;

namespace ProtoMonitor.Component.RabbitMQ
{
    /// <summary>
    /// Handles every captured message: finds its type in the ICD, decodes the body to JSON, and records the
    /// result into the stats service, which raises the SignalR events.
    ///
    /// Decoding is best-effort: an unknown or undecodable message still appears in the live list, with its
    /// metadata and a hex preview.
    /// </summary>
    public class CaptureHandler
    {
        private readonly IProtoTypeRegistry _registry;
        private readonly IMessageStatsService _stats;
        private readonly MonitorAnalysisConfig _config;
        private readonly ILogger<CaptureHandler> _logger;

        public CaptureHandler(
            IProtoTypeRegistry registry,
            IMessageStatsService stats,
            MonitorAnalysisConfig config,
            ILogger<CaptureHandler> logger)
        {
            _registry = registry;
            _stats = stats;
            _config = config;
            _logger = logger;
        }

        public void Handle(string exchange, string routingKey, string amqpType, ReadOnlyMemory<byte> body)
        {
            try
            {
                var message = _registry.Resolve(exchange, routingKey, amqpType, out var reason);
                var envelope = new MessageEnvelope
                {
                    MsgType = message?.Name ?? FirstNotEmpty(amqpType, routingKey, exchange, "Unknown"),
                    Category = message?.Category,
                    RoutingKey = routingKey,
                    TimestampUtc = DateTime.UtcNow,
                    SizeBytes = body.Length,
                    BodyHexPreview = ToHexPreview(body.Span, _config.HexPreviewBytes),
                    DecodeError = reason,
                };

                if (message != null && ShouldDecode(message.Name))
                    Decode(envelope, message, body);

                _stats.Record(envelope);
            }
            catch (Exception ex)
            {
                _logger?.LogError(ex, "Failed to process a message");
            }
        }

        private bool ShouldDecode(string msgType) =>
            _config.DecodeAllKnownTypes || (_config.DecodeTypes?.Contains(msgType, StringComparer.Ordinal) ?? false);

        private void Decode(MessageEnvelope envelope, IcdMessage message, ReadOnlyMemory<byte> body)
        {
            try
            {
                using (var json = JsonDocument.Parse(_registry.Decode(message, body)))
                    envelope.Json = json.RootElement.Clone();
            }
            catch (Exception ex)
            {
                envelope.DecodeError = ex.Message;
            }
        }

        private static string FirstNotEmpty(params string[] values) => values.First(v => !string.IsNullOrEmpty(v));

        private static string ToHexPreview(ReadOnlySpan<byte> body, int max) =>
            BitConverter.ToString(body.Slice(0, Math.Min(max, body.Length)).ToArray()).Replace("-", " ");
    }
}
