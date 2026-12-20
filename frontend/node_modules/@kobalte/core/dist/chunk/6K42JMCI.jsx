// src/primitives/create-interact-outside/utils.ts
import { contains } from "@kobalte/utils";
function getEventOrigin(event) {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  const target = path[0] ?? event.target;
  return target instanceof Element ? { target, path } : null;
}
function getShadowHost(node) {
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}
function retargetChain(target, observer) {
  const chain = [target];
  let node = target;
  for (; ; ) {
    const host = getShadowHost(node);
    if (!host || containsComposed(node.getRootNode(), observer)) {
      return chain.reverse();
    }
    node = host;
    chain.push(node);
  }
}
function containsComposed(parent, child) {
  if (!parent) {
    return false;
  }
  let node = child;
  while (node) {
    if (contains(parent, node)) {
      return true;
    }
    node = getShadowHost(node);
  }
  return false;
}
function closestComposed(element, selector) {
  let node = element;
  while (node) {
    const match = node.closest(selector);
    if (match) {
      return match;
    }
    node = getShadowHost(node);
  }
  return null;
}

export {
  getEventOrigin,
  retargetChain,
  containsComposed,
  closestComposed
};
