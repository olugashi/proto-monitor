using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using ProtoMonitor.Component.Config;

namespace ProtoMonitor.Component.Stats
{
    public interface IMessageStatsService
    {
        /// <summary>Raised for every captured message (lightweight). The SignalR broadcaster subscribes to this.</summary>
        event Action<MessageTick> MessageCaptured;

        /// <summary>Raised for every captured message that carries a decoded/enveloped body worth pushing to subscribers.</summary>
        event Action<MessageEnvelope> MessageEnveloped;

        /// <summary>Records a captured message, updates counters/rate/history, and raises events.</summary>
        void Record(MessageEnvelope envelope);

        IReadOnlyCollection<TypeStat> GetStats();
        TypeStat GetStat(string msgType);
        MessageEnvelope GetLatest(string msgType);
        IReadOnlyList<MessageEnvelope> GetHistory(string msgType, int take);
    }

    /// <summary>
    /// Singleton in-memory store of live message statistics and bounded per-type history.
    /// Thread-safe: capture happens on RabbitMQ consumer threads; reads happen on API threads.
    /// </summary>
    public class MessageStatsService : IMessageStatsService
    {
        private readonly MonitorAnalysisConfig _config;
        private readonly ConcurrentDictionary<string, TypeBucket> _buckets =
            new ConcurrentDictionary<string, TypeBucket>(StringComparer.Ordinal);

        public event Action<MessageTick> MessageCaptured;
        public event Action<MessageEnvelope> MessageEnveloped;

        public MessageStatsService(MonitorAnalysisConfig config)
        {
            _config = config ?? new MonitorAnalysisConfig();
        }

        public void Record(MessageEnvelope envelope)
        {
            if (envelope == null || string.IsNullOrEmpty(envelope.MsgType))
                return;

            var bucket = _buckets.GetOrAdd(envelope.MsgType, t => new TypeBucket(t, _config.HistoryBufferSize));

            long total;
            double rateHz;
            lock (bucket.Sync)
            {
                bucket.TotalCount++;
                total = bucket.TotalCount;
                bucket.SeqNo++;
                envelope.SeqNo = bucket.SeqNo;
                bucket.Category = envelope.Category;
                bucket.LastSeenUtc = envelope.TimestampUtc;
                bucket.LastSizeBytes = envelope.SizeBytes;
                bucket.Latest = envelope;
                bucket.History.Add(envelope);

                bucket.Timestamps.Enqueue(envelope.TimestampUtc);
                TrimWindow(bucket, envelope.TimestampUtc);
                rateHz = ComputeRate(bucket, envelope.TimestampUtc);
            }

            var tick = new MessageTick
            {
                MsgType = envelope.MsgType,
                Category = envelope.Category,
                RoutingKey = envelope.RoutingKey,
                SeqNo = envelope.SeqNo,
                TimestampUtc = envelope.TimestampUtc,
                SizeBytes = envelope.SizeBytes,
                TotalCount = total,
                RateHz = rateHz
            };

            MessageCaptured?.Invoke(tick);
            MessageEnveloped?.Invoke(envelope);
        }

        private void TrimWindow(TypeBucket bucket, DateTime now)
        {
            var cutoff = now.AddSeconds(-_config.RateWindowSeconds);
            while (bucket.Timestamps.TryPeek(out var ts) && ts < cutoff)
                bucket.Timestamps.TryDequeue(out _);
        }

        private double ComputeRate(TypeBucket bucket, DateTime now)
        {
            var count = bucket.Timestamps.Count;
            if (count == 0) return 0;
            var window = _config.RateWindowSeconds;
            return window > 0 ? count / window : 0;
        }

        public IReadOnlyCollection<TypeStat> GetStats()
        {
            return _buckets.Values.Select(ToStat).ToList();
        }

        public TypeStat GetStat(string msgType)
        {
            return _buckets.TryGetValue(msgType, out var b) ? ToStat(b) : null;
        }

        private TypeStat ToStat(TypeBucket b)
        {
            lock (b.Sync)
            {
                TrimWindow(b, DateTime.UtcNow); // otherwise the rate stays when the traffic stops
                return new TypeStat
                {
                    MsgType = b.MsgType,
                    Category = b.Category,
                    TotalCount = b.TotalCount,
                    RateHz = b.Timestamps.Count / (_config.RateWindowSeconds > 0 ? _config.RateWindowSeconds : 1),
                    LastSeenUtc = b.LastSeenUtc,
                    LastSizeBytes = b.LastSizeBytes,
                    SeenOnWire = b.TotalCount > 0
                };
            }
        }

        public MessageEnvelope GetLatest(string msgType)
        {
            return _buckets.TryGetValue(msgType, out var b) ? b.Latest : null;
        }

        public IReadOnlyList<MessageEnvelope> GetHistory(string msgType, int take)
        {
            if (!_buckets.TryGetValue(msgType, out var b)) return Array.Empty<MessageEnvelope>();
            lock (b.Sync)
            {
                return b.History.Snapshot(take);
            }
        }

        private class TypeBucket
        {
            public readonly object Sync = new object();
            public string MsgType;
            public string Category;
            public long TotalCount;
            public long SeqNo;
            public DateTime? LastSeenUtc;
            public int LastSizeBytes;
            public MessageEnvelope Latest;
            public readonly RingBuffer<MessageEnvelope> History;
            public readonly ConcurrentQueue<DateTime> Timestamps = new ConcurrentQueue<DateTime>();

            public TypeBucket(string msgType, int historySize)
            {
                MsgType = msgType;
                History = new RingBuffer<MessageEnvelope>(historySize);
            }
        }
    }
}
