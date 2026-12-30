using System.Threading.Tasks;
using Microsoft.AspNetCore.SignalR;

namespace ProtoMonitor.API.SignalR
{
    /// <summary>
    /// SignalR hub at /hubs/monitor. Every client receives the lightweight tick firehose
    /// (ReceiveTick). To also receive full decoded content for a message type (the center-top
    /// viewer / a LOG tab), the client subscribes to that type; full envelopes are then delivered
    /// via SignalR groups so we don't push every payload to every client.
    /// </summary>
    public class MonitorHub : Hub<IMonitorClient>
    {
        public static string GroupFor(string msgType) => $"type:{msgType}";

        public Task SubscribeType(string msgType) =>
            Groups.AddToGroupAsync(Context.ConnectionId, GroupFor(msgType));

        public Task UnsubscribeType(string msgType) =>
            Groups.RemoveFromGroupAsync(Context.ConnectionId, GroupFor(msgType));
    }
}
