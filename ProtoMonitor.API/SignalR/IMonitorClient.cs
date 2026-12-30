using System.Threading.Tasks;
using ProtoMonitor.Component.Stats;

namespace ProtoMonitor.API.SignalR
{
    /// <summary>Strongly-typed client contract: methods the server invokes on connected clients.</summary>
    public interface IMonitorClient
    {
        /// <summary>Lightweight firehose: one per captured message (no decoded body). Feeds the list + rate graphs.</summary>
        Task ReceiveTick(MessageTick tick);

        /// <summary>Full decoded content, delivered only to clients subscribed to this message type.</summary>
        Task ReceiveMessage(MessageEnvelope envelope);
    }
}
