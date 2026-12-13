// The browser side of a relay test. Tests supply every frame and disconnect.
export class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static last: FakeSocket | undefined;
  readyState = FakeSocket.CONNECTING;
  bufferedAmount = 0;
  closedWith: number | undefined;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close(code = 1005) {
    this.readyState = FakeSocket.CLOSING;
    this.closedWith = code;
  }
}

export function open(ws: FakeSocket) {
  ws.readyState = FakeSocket.OPEN;
  ws.onopen?.();
}
export const say = (ws: FakeSocket, value: object) => ws.onmessage?.({ data: JSON.stringify(value) });
