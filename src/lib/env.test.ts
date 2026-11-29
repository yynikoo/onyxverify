import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeSupabaseUrl } from "./env";

test("keeps a correct project URL", () => {
  assert.equal(normalizeSupabaseUrl("https://abcd1234.supabase.co"), "https://abcd1234.supabase.co");
});

test("converts a dashboard link to the API URL", () => {
  assert.equal(
    normalizeSupabaseUrl("https://supabase.com/dashboard/project/xmckdhwwyrndbqxgglfs"),
    "https://xmckdhwwyrndbqxgglfs.supabase.co",
  );
  assert.equal(
    normalizeSupabaseUrl("https://supabase.com/dashboard/project/abcd1234/settings/api"),
    "https://abcd1234.supabase.co",
  );
});

test("strips trailing slashes and pasted API paths", () => {
  assert.equal(normalizeSupabaseUrl("https://abcd1234.supabase.co/"), "https://abcd1234.supabase.co");
  assert.equal(normalizeSupabaseUrl("https://abcd1234.supabase.co/rest/v1/"), "https://abcd1234.supabase.co");
});
