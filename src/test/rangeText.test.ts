import { test } from "node:test";
import * as assert from "node:assert/strict";
import { rangeValue, shortNumber } from "../parser/rangeText";

test("range numbers are short enough to show their exponent", () => {
  assert.equal(shortNumber(3.5236812345e-9), "3.5237e-9");
  assert.equal(shortNumber(0.9999912345), "0.99999");
  assert.equal(shortNumber(210000000000), "210000000000");
  assert.equal(shortNumber(0), "0");
  assert.ok(shortNumber(-1.23456789e-12).length <= 11);
});

test("editing one limit leaves the other one exact", () => {
  const exact = 0.123456789;
  assert.equal(rangeValue(shortNumber(exact), exact), exact);
  assert.equal(rangeValue("0.2", exact), 0.2);
  assert.equal(rangeValue("0.12346", undefined), 0.12346);
});
