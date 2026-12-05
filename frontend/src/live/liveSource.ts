/** What the live stream tells the app. The source calls these; it never carries lobby data (ADR 0019 point 2). */
export type LiveEvents = {
  /** The stream is open, after the first connect and after every reconnect. */
  onOpen: () => void;
  onGroupChanged: (groupId: string) => void;
  /** The connection broke and the source tries again by itself. */
  onInterrupted: () => void;
  /** The server refused the stream (401, 503): the source has stopped and does not try again. */
  onStopped: () => void;
};

/** The port to the live updates stream. `open` returns the function that closes it. */
export type LiveSource = {
  open: (events: LiveEvents) => () => void;
};
