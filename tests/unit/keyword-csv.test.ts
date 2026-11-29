import { describe, expect, it } from "vitest";
import { parseKeywordCsv } from "@/lib/keywords/csv";
import { normalizeKeyword } from "@/lib/keywords/normalize";

describe("normalizeKeyword", () => {
  it("lower-cases, trims and collapses spaces", () => {
    expect(normalizeKeyword("  Emergency   Plumber AUSTIN ")).toBe("emergency plumber austin");
  });
});

describe("parseKeywordCsv", () => {
  it("reads a simple file with metrics", () => {
    const result = parseKeywordCsv("Keyword,Volume,KD,CPC,Intent\nplumber austin,1200,35,4.50,Transactional\n");
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      { term: "plumber austin", searchVolume: 1200, difficulty: 35, cpc: 4.5, intent: "TRANSACTIONAL", country: undefined, language: undefined },
    ]);
    expect(result.columns).toMatchObject({ term: "Keyword", searchVolume: "Volume", difficulty: "KD", cpc: "CPC" });
  });

  it("understands common tool exports: thousands separators, %, $, quoted fields, BOM", () => {
    const csv = '﻿"Keyword","Search Volume","Keyword Difficulty","CPC (USD)"\n"plumber, austin","1,900","42%","$3.10"\n';
    const [row] = parseKeywordCsv(csv).rows;
    expect(row).toMatchObject({ term: "plumber, austin", searchVolume: 1900, difficulty: 42, cpc: 3.1 });
  });

  it("treats blanks, dashes and ranges as unknown rather than errors", () => {
    const result = parseKeywordCsv("keyword,volume,difficulty\na,,\nb,-,n/a\nc,1K – 10K,\n");
    expect(result.errors).toEqual([]);
    expect(result.rows.map((r) => r.searchVolume)).toEqual([null, null, null]);
  });

  it("maps short intent codes and takes the first of several", () => {
    const result = parseKeywordCsv("keyword,intent\na,c\nb,\"Informational, Commercial\"\nc,unknown\n");
    expect(result.rows.map((r) => r.intent)).toEqual(["COMMERCIAL", "INFORMATIONAL", null]);
  });

  it("accepts a single column of keywords without a recognised header", () => {
    const result = parseKeywordCsv("dentist austin\nteeth whitening\n");
    expect(result.rows.map((r) => r.term)).toEqual(["dentist austin", "teeth whitening"]);
  });

  it("reports rows with problems by line number and keeps the rest", () => {
    const result = parseKeywordCsv("keyword,difficulty\ngood,10\n,5\nbad kd,150\n");
    expect(result.rows.map((r) => r.term)).toEqual(["good"]);
    expect(result.errors).toEqual([
      { line: 3, message: "Enter a keyword" },
      { line: 4, message: "Difficulty must be at most 100" },
    ]);
  });

  it("drops duplicate keywords within the file", () => {
    const result = parseKeywordCsv("keyword\nPlumber\nplumber \nplumber austin\n");
    expect(result.rows).toHaveLength(2);
    expect(result.duplicates).toBe(1);
  });

  it("explains when there's no keyword column", () => {
    const result = parseKeywordCsv("name,count\na,1\n");
    expect(result.rows).toEqual([]);
    expect(result.errors[0].message).toMatch(/keyword column/i);
  });

  it("validates country and language codes", () => {
    const result = parseKeywordCsv("keyword,country,language\na,GB,en\nb,xx,en\n");
    expect(result.rows).toEqual([expect.objectContaining({ term: "a", country: "gb", language: "en" })]);
    expect(result.errors[0]).toEqual({ line: 3, message: "Unknown country code" });
  });

  it("caps imports at 2,000 keywords", () => {
    const csv = "keyword\n" + Array.from({ length: 2005 }, (_, i) => `kw ${i}`).join("\n");
    const result = parseKeywordCsv(csv);
    expect(result.rows).toHaveLength(2000);
    expect(result.errors[0].message).toMatch(/first 2000/);
  });
});
