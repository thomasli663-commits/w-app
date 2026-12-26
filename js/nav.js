// The screens that are open, one on top of the other. Swiping from the edge goes back, because the browser's
// own history follows along.

export function createNavigation(first, onChange) {
  let lastKey = 0;
  const screen = (name, params = {}) => ({ key: ++lastKey, name, params });
  let stack = [screen(first)];

  // Where the browser's history is. It answers late, so the screens don't wait for it.
  let position = history.state?.position ?? 0;
  let isTurning = false;
  if (history.state?.position === undefined) history.replaceState({ position }, "");

  function follow() {
    if (isTurning) return;
    const wanted = stack.length - 1;
    if (position > wanted) {
      isTurning = true;
      history.go(wanted - position);
    }
    while (position < wanted) history.pushState({ position: ++position }, "");
  }

  function set(screens) {
    stack = screens;
    onChange();
    follow();
  }

  addEventListener("popstate", ({ state }) => {
    position = state?.position ?? 0;
    const wasUs = isTurning;
    isTurning = false;
    if (!wasUs && position < stack.length - 1) {
      stack = stack.slice(0, position + 1);
      onChange();
    }
    follow();
  });
  follow();

  return {
    get stack() {
      return stack;
    },
    open(name, params) {
      // A quick second tap must not open the same screen twice.
      const top = stack.at(-1);
      if (top.name === name && JSON.stringify(top.params) === JSON.stringify(params ?? {})) return;
      set([...stack, screen(name, params)]);
    },
    replace: (name, params) => set([...stack.slice(0, -1), screen(name, params)]),
    back: () => stack.length > 1 && set(stack.slice(0, -1)),
    /** Closes everything above the last screen with this name. */
    backTo: (name) => set(stack.slice(0, stack.findLastIndex((open) => open.name === name) + 1)),
    /** Closes the last screen with this name and everything above it. */
    close: (name) => set(stack.slice(0, stack.findLastIndex((open) => open.name === name))),
  };
}
