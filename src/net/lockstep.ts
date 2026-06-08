import type { CommandEnvelope } from "../shared/commands";

export type LobbyMessage =
  | { readonly type: "hello"; readonly name: string }
  | { readonly type: "command"; readonly command: CommandEnvelope }
  | { readonly type: "hash"; readonly tick: number; readonly hash: string }
  | { readonly type: "pause"; readonly reason: string }
  | { readonly type: "resume" };

export class LockstepClient {
  private socket: WebSocket | undefined;

  constructor(private readonly onCommand: (command: CommandEnvelope) => void) {}

  connect(url: string): void {
    this.socket = new WebSocket(url);
    this.socket.addEventListener("open", () => {
      this.send({ type: "hello", name: "browser-client" });
    });
    this.socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") {
        return;
      }
      const message = JSON.parse(event.data) as LobbyMessage;
      if (message.type === "command") {
        this.onCommand(message.command);
      }
    });
  }

  send(message: LobbyMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  sendCommand(command: CommandEnvelope): void {
    this.send({ type: "command", command });
  }
}
