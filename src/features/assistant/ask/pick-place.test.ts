// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { describePlace, pickPlace } from "./pick-place";

const $ = (selector: string) => document.querySelector(selector)!;

beforeEach(() => {
  window.history.replaceState(null, "", "/projekty");
  document.body.innerHTML = `
    <aside><ul><li id="side">Dziś</li></ul></aside>
    <main>
      <header data-ask-keep><button id="head">Dodaj</button></header>
      <section aria-labelledby="h1"><header><h2 id="h1">:: 02 · Przebieg dnia</h2><button id="inner">Sortuj</button></header>
        <table><tbody>
          <tr id="row"><td><b id="name">Projekt z baz danych — drony</b></td><td>3/5</td><td>termin 20.11</td></tr>
          <tr id="marked-row"><td><span id="block" data-ask="block" data-ask-module="calendar" data-ask-label="Nauka do kolokwium" data-ask-detail="dziś 18:30–20:00" data-ask-ref="#a1b2c3d4">Nauka</span></td></tr>
        </tbody></table>
        <ul><li id="item"><a id="link" href="/projekty/1">Strona Fanaberia</a><span>Klient</span></li></ul>
        <p id="loose">Tekst</p>
      </section>
      <div><p id="nowhere">Poza sekcją</p></div>
      <section aria-labelledby="h2"><h2 id="h2"><b>Czas w tygodniu</b> :: 03</h2><p id="in-b">x</p></section>
      <section aria-labelledby="h3"><h2 id="h3">${"Bardzo długa nazwa sekcji, która nie mieści się w odznace dymku".repeat(2)}</h2><p id="long">x</p></section>
      <section aria-labelledby="h4"><h2 id="h4">3 cele</h2><p id="count">x</p></section>
      <div role="dialog"><p id="dialog">Okno</p></div>
      <div data-ask-ui><p id="bubble">Dymek</p></div>
    </main>`;
});

describe("pickPlace", () => {
  it("a marked element wins over its row and its section", () => {
    expect(pickPlace($("#block"))).toBe($("#block"));
  });

  it("without a mark: a table row, then a list item, then a section with a heading", () => {
    expect(pickPlace($("#name"))).toBe($("#row"));
    expect(pickPlace($("#link"))).toBe($("#item"));
    expect(pickPlace($("#loose"))).toBe($("section"));
    expect(pickPlace($("#nowhere"))).toBeNull();
    // A header inside a section is part of it
    expect(pickPlace($("#inner"))).toBe($("section"));
  });

  it("nothing outside main, in the header, a dialog or the bubble", () => {
    for (const id of ["#side", "#head", "#dialog", "#bubble"]) expect(pickPlace($(id))).toBeNull();
  });
});

describe("describePlace", () => {
  it("a marked element gives its own module, label, detail and number", () => {
    expect(describePlace($("#block"))).toEqual({ kind: "block", module: "calendar", label: "Nauka do kolokwium", detail: "dziś 18:30–20:00", ref: "#a1b2c3d4" });
  });

  it("a row: its first text is the label, the rest the detail; the module comes from the address", () => {
    expect(describePlace($("#row"))).toEqual({ kind: "row", module: "projects", label: "Projekt z baz danych — drony", detail: "3/5 · termin 20.11" });
  });

  it("a section: its heading without the prefix, cut to 48 letters", () => {
    expect(describePlace($("section")!)).toEqual({ kind: "section", module: "projects", label: "Przebieg dnia" });
    expect(describePlace(pickPlace($("#in-b"))!).label).toBe("Czas w tygodniu");
    expect(describePlace(pickPlace($("#long"))!).label).toHaveLength(48);
    // Only the numbering of the mockups goes, not a number that is part of the name
    expect(describePlace(pickPlace($("#count"))!).label).toBe("3 cele");
  });
});
