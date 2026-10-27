import { describe, expect, it } from "vitest";
import { changedSettings, rebaseSettingsDraft } from "@/lib/site-settings-draft";

describe("Site & Galeria safe loading", () => {
  it("fills an untouched empty form when saved settings arrive", () => {
    expect(rebaseSettingsDraft({ name: "", pix_key: "" }, { name: "", pix_key: "" }, { name: "POUSADA VALE DO SOL", pix_key: "57.263.029/0001-83" })).toEqual({ name: "POUSADA VALE DO SOL", pix_key: "57.263.029/0001-83" });
  });
  it("preserves explicit edits while refreshing other saved fields", () => {
    expect(rebaseSettingsDraft({ name: "Pousada", phone: "" }, { name: "Pousada Vale do Sol", phone: "" }, { name: "Pousada", phone: "5513991999253" })).toEqual({ name: "Pousada Vale do Sol", phone: "5513991999253" });
  });
  it("does not submit untouched blanks or unrelated settings", () => {
    expect(changedSettings({ name: "Pousada", cover_url: "", pix_key: "57.263.029/0001-83" }, { name: "POUSADA VALE DO SOL", cover_url: "", pix_key: "57.263.029/0001-83" })).toEqual({ name: "POUSADA VALE DO SOL" });
  });
  it("allows deliberately clearing an existing field", () => {
    expect(changedSettings({ slogan: "Anterior" }, { slogan: "" })).toEqual({ slogan: "" });
  });
});