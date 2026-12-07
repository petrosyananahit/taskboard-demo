import { DurableObject } from "cloudflare:workers";
import type { LiveMessage } from "../shared/types";
import type { Env } from "./app";

const MAX_CONNECTIONS = 60;

/** One room for each project. It passes changes to everyone who has the project open and knows who is online. */
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the room up, so an open tab costs nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** The Worker has already checked the person and puts the id in the header. */
  override async fetch(request: Request): Promise<Response> {
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS) return new Response("The room is full", { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [request.headers.get("x-user")!]);
    this.sendOnline();
    return new Response(null, { status: 101, webSocket: client });
  }

  send(message: LiveMessage, userIds?: string[]) {
    const sockets = userIds ? userIds.flatMap((id) => this.ctx.getWebSockets(id)) : this.ctx.getWebSockets();
    const text = JSON.stringify(message);
    for (const socket of sockets) {
      try {
        socket.send(text);
      } catch {
        // The connection is closing.
      }
    }
  }

  disconnect(userId: string) {
    // A close can arrive seconds late. This makes the page ask for the data at once and find out that it has no access.
    this.send({ type: "reload" }, [userId]);
    for (const socket of this.ctx.getWebSockets(userId)) socket.close(4003, "No access");
  }

  override webSocketClose(socket: WebSocket) {
    this.sendOnline(socket);
  }
  override webSocketError(socket: WebSocket) {
    this.sendOnline(socket);
  }

  private sendOnline(closing?: WebSocket) {
    const open = this.ctx.getWebSockets().filter((s) => s !== closing && s.readyState === WebSocket.OPEN);
    this.send({ type: "online", ids: [...new Set(open.flatMap((s) => this.ctx.getTags(s)))] });
  }
}
