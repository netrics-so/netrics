import type { ReactElement } from "react";

/*
 * An element as Next hands it to a client component in development when
 * a Server Component built it and its model waits on another chunk: a
 * lazy reference around a resolved Flight chunk (React's lazy node shape,
 * `{ $$typeof: Symbol.for("react.lazy"), _payload, _init }`). It has no
 * `props`; React renders it, and `Children.toArray` resolves it. Seen on
 * `next dev` (#1227): `$$typeof` react.lazy, keys `$$typeof, _payload,
 * _init, _debugInfo, _store`, `_payload.status` "fulfilled". Tests only.
 */
export function fromServer<E extends ReactElement>(element: E): E {
  const chunk = {
    status: "fulfilled",
    value: element,
    then(resolve: (value: E) => void) {
      resolve(element);
    },
  };
  return {
    $$typeof: Symbol.for("react.lazy"),
    _payload: chunk,
    _init: (payload: typeof chunk) => payload.value,
  } as unknown as E;
}
