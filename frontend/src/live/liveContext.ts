import { createContext } from "react";

/** A listener hears the ID of a changed group, or `null` when the stream (re)opened and everything may have changed. */
export type LiveListener = (groupId: string | null) => void;

export type LiveConnection = {
  subscribe: (listener: LiveListener) => () => void;
  paused: boolean;
};

/** Outside a LiveProvider (the logged-out pages, a component test) nothing is live and nothing is paused. */
export const LiveContext = createContext<LiveConnection>({
  subscribe: () => () => undefined,
  paused: false,
});
