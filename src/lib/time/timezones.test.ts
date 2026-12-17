import { describe, expect, it } from "vitest";
import {
  formatClockTime,
  safeTimezone,
  timezoneOptions,
  utcOffsetLabel,
} from "./timezones";

const november = new Date("2026-11-17T12:00:00Z");
const july = new Date("2026-07-17T12:00:00Z");

describe("utcOffsetLabel", () => {
  it("returns the winter and summer offset", () => {
    expect(utcOffsetLabel("Europe/Warsaw", november)).toBe("UTC+01:00");
    expect(utcOffsetLabel("Europe/Warsaw", july)).toBe("UTC+02:00");
  });
  it("uses the minus sign U+2212", () => {
    expect(utcOffsetLabel("America/New_York", november)).toBe("UTC−05:00");
  });
  it("handles half an hour and UTC", () => {
    expect(utcOffsetLabel("Asia/Kolkata", november)).toBe("UTC+05:30");
    expect(utcOffsetLabel("UTC", november)).toBe("UTC+00:00");
  });
});

describe("timezoneOptions", () => {
  it("has 6 zones, Warsaw first", () => {
    const o = timezoneOptions(november);
    expect(o).toHaveLength(6);
    expect(o[0]).toEqual({
      value: "Europe/Warsaw",
      city: "Warszawa",
      offset: "UTC+01:00",
    });
  });
  it("adds a detected zone from outside the list", () => {
    const o = timezoneOptions(november, "Asia/Kolkata");
    expect(o).toHaveLength(7);
    expect(o[6].city).toBe("Kolkata");
  });
  it("does not repeat a zone from the list or add an invalid one", () => {
    expect(timezoneOptions(november, "Europe/Berlin")).toHaveLength(6);
    expect(timezoneOptions(november, "Mars/Base")).toHaveLength(6);
  });
  it("turns _ into a space in the city", () => {
    const o = timezoneOptions(november, "America/Los_Angeles");
    expect(o[6].city).toBe("Los Angeles");
  });
});

describe("safeTimezone", () => {
  it("returns a valid zone or Europe/Warsaw", () => {
    expect(safeTimezone(undefined)).toBe("Europe/Warsaw");
    expect(safeTimezone(null)).toBe("Europe/Warsaw");
    expect(safeTimezone("Mars/Base")).toBe("Europe/Warsaw");
    expect(safeTimezone("Asia/Kolkata")).toBe("Asia/Kolkata");
  });
});

describe("formatClockTime", () => {
  it("formats 24h and 12h", () => {
    expect(formatClockTime(8, 0, "24")).toBe("08:00");
    expect(formatClockTime(24, 0, "24")).toBe("24:00");
    expect(formatClockTime(24, 0, "12")).toBe("12:00 AM");
    expect(formatClockTime(17, 0, "12")).toBe("5:00 PM");
    expect(formatClockTime(0, 30, "12")).toBe("12:30 AM");
  });
});
