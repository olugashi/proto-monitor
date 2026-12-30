using System.Threading;
using System.Threading.Tasks;
using ProtoMonitor.Component.Stats;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProtoMonitor.API.SignalR
{
    /// <summary>
    /// Bridges the in-memory stats service to SignalR clients. Subscribes to the stats events on
    /// startup and forwards: every tick to all clients, and every full envelope to the group of
    /// clients subscribed to that message type.
    /// </summary>
    public class MonitorBroadcaster : IHostedService
    {
        private readonly IMessageStatsService _stats;
        private readonly IHubContext<MonitorHub, IMonitorClient> _hub;
        private readonly ILogger<MonitorBroadcaster> _logger;

        public MonitorBroadcaster(
            IMessageStatsService stats,
            IHubContext<MonitorHub, IMonitorClient> hub,
            ILogger<MonitorBroadcaster> logger)
        {
            _stats = stats;
            _hub = hub;
            _logger = logger;
        }

        public Task StartAsync(CancellationToken cancellationToken)
        {
            _stats.MessageCaptured += OnMessageCaptured;
            _stats.MessageEnveloped += OnMessageEnveloped;
            _logger?.LogInformation("MonitorBroadcaster wired to stats service.");
            return Task.CompletedTask;
        }

        public Task StopAsync(CancellationToken cancellationToken)
        {
            _stats.MessageCaptured -= OnMessageCaptured;
            _stats.MessageEnveloped -= OnMessageEnveloped;
            return Task.CompletedTask;
        }

        private void OnMessageCaptured(MessageTick tick)
        {
            // Fire-and-forget; SignalR handles per-connection buffering.
            _ = _hub.Clients.All.ReceiveTick(tick);
        }

        private void OnMessageEnveloped(MessageEnvelope envelope)
        {
            _ = _hub.Clients.Group(MonitorHub.GroupFor(envelope.MsgType)).ReceiveMessage(envelope);
        }
    }
}
