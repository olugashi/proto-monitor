using System;
using System.Collections.Generic;

namespace ProtoMonitor.Component.Stats
{
    /// <summary>
    /// Fixed-capacity ring buffer keeping the most-recent N items. Not thread-safe on its own;
    /// callers (TypeBucket) guard it with a lock. Newest item is last in the returned snapshot.
    /// </summary>
    public class RingBuffer<T>
    {
        private readonly T[] _items;
        private int _start;   // index of oldest item
        private int _count;

        public RingBuffer(int capacity)
        {
            if (capacity < 1) capacity = 1;
            _items = new T[capacity];
        }

        public int Count => _count;
        public int Capacity => _items.Length;

        public void Add(T item)
        {
            if (_count < _items.Length)
            {
                _items[(_start + _count) % _items.Length] = item;
                _count++;
            }
            else
            {
                _items[_start] = item;
                _start = (_start + 1) % _items.Length;
            }
        }

        /// <summary>Returns up to <paramref name="take"/> most-recent items, oldest-first. take &lt;= 0 returns all.</summary>
        public IReadOnlyList<T> Snapshot(int take)
        {
            var n = _count;
            if (take > 0 && take < n) n = take;
            var result = new List<T>(n);
            // most-recent n items => start from (_start + _count - n)
            var first = (_start + _count - n) % _items.Length;
            for (int i = 0; i < n; i++)
                result.Add(_items[(first + i) % _items.Length]);
            return result;
        }
    }
}
