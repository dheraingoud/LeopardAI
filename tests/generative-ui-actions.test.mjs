// Tests the real components/chat/leopard/generative-ui/actions.ts: an
// interactive generative-UI component fires its `_action` payload, and the
// payload becomes the next user turn the model reads.

import {
  actionToUserTurn,
  createLeopardDispatch,
} from "../components/chat/leopard/generative-ui/actions.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  t.equal(actionToUserTurn({ type: "launch_rocket" }), "Launch rocket", "a bare action reads as words");
  t.equal(actionToUserTurn({ type: "add_to_cart", itemId: "a1", qty: 2 }), "Add to cart\nItem id: a1\nQty: 2", "details read as lines");
  t.equal(actionToUserTurn({ type: "set_theme", $input: "dark" }), "Set theme: dark", "a single value follows the action");
  t.equal(actionToUserTurn({ type: "submit-plan", $input: { plan: "Free", addOns: ["A", "B"], agree: true, note: "" } }), "Submit plan\nPlan: Free\nAdd ons: A, B\nAgree: yes", "a form reads as answers");
  t.ok(actionToUserTurn({ type: "x", $input: { a: { b: 1 } } }).includes('{"b":1}'), "nested values survive");

  const sent = [];
  const dispatch = createLeopardDispatch((action) => sent.push(action));
  dispatch({ type: "go", id: 7 });
  t.equal(sent.length, 1, "a dispatched action reaches the sender");
  t.equal(sent[0].type, "go", "the sender receives the action type");
  t.equal(sent[0].id, 7, "the sender receives the action details");

  dispatch({ type: "" });
  t.equal(sent.length, 1, "an action without a type is dropped");
  dispatch({});
  t.equal(sent.length, 1, "an action with no type at all is dropped");

  return { passed: t.passed, failed: t.failed };
}
