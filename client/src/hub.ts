import * as signalR from '@microsoft/signalr';
import type { MessageEnvelope, MessageTick } from './types';
import { useMonitor } from './store';

/**
 * Owns the single SignalR connection to /hubs/monitor and keeps the server-side per-type
 * content subscriptions in sync with the set of types the UI currently needs full content for
 * (selected type + open LOG tabs). Ticks arrive for all types; full envelopes only for subscribed.
 */
class MonitorHubClient {
  private connection: signalR.HubConnection | null = null;
  private subscribed = new Set<string>();
  private started = false;

  async start() {
    if (this.started) return;
    this.started = true;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/monitor')
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on('ReceiveTick', (tick: MessageTick) => useMonitor.getState().onTick(tick));
    connection.on('ReceiveMessage', (env: MessageEnvelope) => useMonitor.getState().onMessage(env));

    connection.onreconnecting(() => useMonitor.getState().setConnection('connecting'));
    connection.onreconnected(async () => {
      useMonitor.getState().setConnection('connected');
      // re-establish server-side subscriptions after a reconnect
      const wanted = [...this.subscribed];
      this.subscribed.clear();
      await this.syncSubscriptions(wanted);
    });
    connection.onclose(() => useMonitor.getState().setConnection('disconnected'));

    this.connection = connection;

    try {
      await connection.start();
      useMonitor.getState().setConnection('connected');
    } catch {
      useMonitor.getState().setConnection('disconnected');
      setTimeout(() => {
        this.started = false;
        void this.start();
      }, 3000);
    }
  }

  /** Diff the desired subscription set against the current one and issue Subscribe/Unsubscribe. */
  async syncSubscriptions(wanted: string[]) {
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) return;
    const want = new Set(wanted);

    for (const t of want) {
      if (!this.subscribed.has(t)) {
        try {
          await this.connection.invoke('SubscribeType', t);
          this.subscribed.add(t);
        } catch {
          /* will retry on next sync */
        }
      }
    }
    for (const t of [...this.subscribed]) {
      if (!want.has(t)) {
        try {
          await this.connection.invoke('UnsubscribeType', t);
          this.subscribed.delete(t);
        } catch {
          /* ignore */
        }
      }
    }
  }
}

export const hub = new MonitorHubClient();
