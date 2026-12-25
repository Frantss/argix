import { safeParse } from "@argix/parse";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { complete } from "./complete";
import { declaration, describe } from "./describe";
import {
  type Lesson,
  original,
  programName,
  sectionName,
  sourceFor,
} from "./docs";
import { execute, prompts, runPrompt, words } from "./execute";
import { invoke } from "./invoke";
import { history as historyText } from "./programs/rel";
import { recipeFor } from "./recipes";
import { fullSource } from "./src/books";
import { stream } from "./stream";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
function icon(node: HTMLElement, id: string, label: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `#${id}`);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  node.replaceChildren(svg);
  node.classList.add("icon");
  node.title = label;
  node.setAttribute("aria-label", label);
}
const drafts = new Map<Lesson, string>();
const draftFor = (item: Lesson) => drafts.get(item) ?? original(item);
const highlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.string, color: "var(--green)" },
    { tag: [tags.keyword, tags.bool], color: "var(--keyword)" },
    { tag: tags.function(tags.variableName), color: "var(--call)" },
    { tag: tags.propertyName, color: "var(--blue)" },
  ]),
);
const extensions = [
  javascript({ typescript: true }),
  EditorView.lineWrapping,
  highlight,
];

export function mount(
  item: Lesson,
  setMode: (mode: string) => void,
  direct = false,
) {
  const page = item.topic;
  const content = get("content"),
    menu = get("menu"),
    session = get("session"),
    output = get("output"),
    screen = get("screen");
  const input = get<HTMLInputElement>("command");

  const editors: EditorView[] = [];
  let editing = false;

  let running = direct,
    generation = 0;
  const nameOf = (item: Lesson) => programName(item.commands[0]);
  const buttons = () => Array.from(menu.querySelectorAll("button"));

  function text(parent: HTMLElement, tag: string, value: string, style = "") {
    const node = document.createElement(tag);
    node.className = style;
    node.textContent = value;
    parent.append(node);
    return node;
  }
  function button(parent: HTMLElement, label: string, click: () => void) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.onclick = click;
    parent.append(node);
    return node;
  }
  function choice(label: string, click: () => void, detail = "") {
    const n = buttons().length + 1;
    const node = button(menu, "", click);
    text(node, "span", `[${n}]`, "number");
    text(node, "span", label);
    if (detail) text(node, "small", detail);
    return node;
  }

  const params = new URLSearchParams(location.search);
  let commits = params.get("commits") ?? historyText;
  let first = direct ? params.get("argv") : null;
  let cancelPrompt: (() => void) | undefined;
  function choose(question: string, options: string[]) {
    return new Promise<number>((resolve) => {
      setMode("prompt");
      input.disabled = true;
      get("presets").hidden = true;
      const heading = text(content, "div", question, "path");
      function answer(index: number) {
        cancelPrompt = undefined;
        heading.remove();
        menu.replaceChildren();
        get("presets").hidden = false;
        input.disabled = false;
        setMode("run");
        resolve(index);
      }
      cancelPrompt = () => answer(-1);
      for (const [i, label] of options.entries())
        choice(label, () => answer(i));
      buttons()[0]?.focus();
    });
  }
  function fixture() {
    const details = text(content, "details", "");
    text(details, "summary", "Edit commit history");
    const field = document.createElement("textarea");
    field.className = "fixture";
    field.setAttribute("aria-label", "Commit history");
    field.value = commits;
    field.oninput = () => {
      commits = field.value;
    };
    details.append(field);
    button(details, "Reset commits", () => {
      commits = historyText;
      field.value = commits;
    });
  }
  let stopStream: (() => void) | undefined;
  function changeScreen(next: boolean) {
    stopStream?.();
    running = next;
    render();
    stopStream = stream(screen, next ? 400 : 220);
  }
  function back() {
    cancelPrompt?.();
    if (editing) finishEdit();
    else changeScreen(false);
  }
  function clearTopic() {
    for (const editor of editors.splice(0)) editor.destroy();
    content.replaceChildren();
    menu.replaceChildren();
  }
  function render() {
    generation++;
    editing = false;
    menu.classList.remove("editing");
    clearTopic();
    output.replaceChildren();
    get("presets").replaceChildren();
    dismiss();
    session.hidden = true;
    if (item.topic === "terminal.select") {
      const selection = get("selection");
      selection.hidden = true;
      selection.textContent = "";
    }

    setMode(running ? "run" : "read");
    if (running) play(item);
    else read(item);
    screen.scrollTo({ top: 0, behavior: "instant" });
    buttons()[0]?.focus({ preventScroll: true });
  }
  function read(item: Lesson) {
    const name = nameOf(item);
    const source = draftFor(item);

    text(content, "p", item.hint);
    const code = sourceFor(item, source);
    const container = text(content, "div", "", "source");
    function codeView(doc: string, editable = false) {
      const view = new EditorView({
        doc,
        parent: container,
        extensions: [
          ...extensions,
          ...(editable
            ? [
                history(),
                keymap.of([...defaultKeymap, ...historyKeymap]),
                EditorView.contentAttributes.of({
                  "aria-label": "Edit declaration",
                }),
              ]
            : [EditorView.editable.of(false)]),
        ],
      });
      editors.push(view);
      return view;
    }
    if (editing) {
      const start = code.indexOf("const cli = ");
      const end = item.book ? code.length : code.indexOf(";\n\n", start) + 1;
      codeView(code.slice(0, start - 1));
      const draft = codeView(code.slice(start, end), true);
      codeView(code.slice(end + 1));
      const status = text(content, "div", "", "error");
      status.setAttribute("role", "alert");
      function apply() {
        const source = draft.state.doc
          .toString()
          .trim()
          .replace(/^const\s+cli\s*=\s*/, "")
          .replace(/;$/, "");
        try {
          const info = describe(source);
          if (info.name !== name)
            throw Error(
              `Keep the command name "${name}" so the example still runs.`,
            );
          if (
            name === "greet" &&
            !info.options.some(
              (field) => field.kind === "flag" && field.name === "shout",
            )
          )
            throw Error("Keep the shout flag so the greeting can use it.");
          drafts.set(item, source);
          finishEdit();
        } catch (error) {
          status.textContent =
            error instanceof Error ? error.message : String(error);
          draft.focus();
        }
      }
      icon(button(menu, "", apply), "apply", "Apply changes");
      icon(button(menu, "", finishEdit), "cancel", "Cancel edit");
      const reset = button(menu, "", () => {
        draft.dispatch({
          changes: {
            from: 0,
            to: draft.state.doc.length,
            insert: `const cli = ${original(item)};`,
          },
        });
        status.textContent = "";
        draft.focus();
      });
      icon(reset, "reset", "Reset declaration");
      draft.dom.addEventListener(
        "keydown",
        (event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        },
        true,
      );
      draft.focus();
      return;
    }
    codeView(code);
    if (item.book) {
      const details = text(content, "details", "");
      text(details, "summary", "Full TypeScript source");
      text(details, "pre", fullSource(item.book, source), "source");
      if (item.book === "rel") fixture();
    }
    const run = choice(
      "Run example",
      () => changeScreen(true),
      item.topic === "terminal.select" ? "select()" : item.commands[0],
    );
    run.className = "primary";
    if (name)
      choice("Edit declaration", () => {
        editing = true;
        updateTopic(item);
      });
    const feedback = text(container, "span", "", "feedback");
    feedback.setAttribute("role", "status");
    const copy = button(container, "", async () => {
      try {
        await navigator.clipboard.writeText(
          item.book ? fullSource(item.book, source) : code,
        );
        feedback.textContent = "Copied";
      } catch {
        feedback.textContent = "Select the code to copy it";
      }
    });
    icon(copy, "copy", "Copy TypeScript");
  }
  function updateTopic(item: Lesson) {
    const top = screen.scrollTop;
    clearTopic();
    menu.classList.toggle("editing", editing);

    setMode(editing ? "edit" : "read");
    read(item);
    if (!editing) buttons()[1]?.focus({ preventScroll: true });
    screen.scrollTo({ top, behavior: "instant" });
  }
  function finishEdit() {
    editing = false;
    updateTopic(item);
  }
  let commands: string[] = [],
    cursor = 0;
  function play(item: Lesson) {
    const name = nameOf(item);
    const section = sectionName(item);
    text(
      content,
      "div",
      page === "terminal.select" ? section : `${section} · ${item.title}`,
      "path",
    );
    if (item.prompt) {
      const promptKey = item.prompt;
      const prompt = prompts[item.prompt];
      text(content, "h2", prompt.title);
      text(content, "p", prompt.hint);
      const result = get("selection");
      result.hidden = false;
      for (const [i, format] of prompt.options.entries()) {
        const option = choice(format.label, async () => {
          const current = ++generation;
          try {
            const output = await runPrompt(promptKey, i);
            if (current !== generation) return;
            for (const row of buttons())
              row.setAttribute("aria-pressed", String(row === option));
            result.textContent = output;
          } catch (error) {
            if (current === generation) result.textContent = String(error);
          }
        });
        option.setAttribute("aria-pressed", "false");
      }
      return;
    }
    text(content, "h2", item.book ? `Example: ${name}` : `${name} CLI`);
    text(content, "p", item.hint);

    if (item.book === "rel") fixture();
    session.hidden = false;
    input.value = "";
    commands = [];
    cursor = 0;
    for (const cmd of item.commands)
      button(get("presets"), cmd, () => run(cmd));
    void run(first || item.commands[0]);
    first = null;
  }
  async function run(value: string) {
    if (!running || !item || !value.trim()) return;
    const current = generation;
    const source = draftFor(item);
    dismiss();
    input.value = "";
    commands.push(value);
    cursor = commands.length;
    const snapshot = commits;
    const turn = text(output, "div", "", "turn");
    text(turn, "div", `$ ${value}`, "echo");
    try {
      const cli = declaration(source);
      if (item.book) {
        const result = await invoke(item.book, source, value, commits, choose);
        if (current !== generation) return;
        if (result.stdout) text(turn, "pre", result.stdout, "result");
        if (result.stderr) text(turn, "pre", result.stderr, "error");
        text(turn, "div", `exit code: ${result.code}`);
        const link = button(turn, "Copy link", async () => {
          const url = new URL(
            item.book === "rel" ? "/play/" : location.pathname,
            location.href,
          );
          url.searchParams.set("argv", value);
          if (snapshot !== historyText)
            url.searchParams.set("commits", snapshot);
          try {
            await navigator.clipboard.writeText(url.href);
            link.textContent = "Copied";
          } catch {
            link.textContent = url.href;
          }
        });
      } else if (item.topic === "parse.safeParse") {
        const name = nameOf(item);
        const [cmd, ...argv] = words(value);
        if (cmd !== name) throw Error(`Start with ${name}.`);
        const result = await safeParse(cli, argv);
        text(
          turn,
          "pre",
          result.success
            ? `success: true\n${recipeFor(name)?.output(result.data as Record<string, unknown>) ?? JSON.stringify(result.data, null, 2)}`
            : `success: false\n${result.error.message}`,
        );
      } else {
        const result = await execute(cli, value);
        if (item.topic === "runner.run")
          text(
            turn,
            "div",
            result.executed ? "execute() called" : "execute() skipped",
          );
        if (result.stdout) text(turn, "pre", result.stdout, "result");
        if (result.stderr) text(turn, "pre", result.stderr, "error");
        if (
          result.sources &&
          ["parse.parse", "precedence"].includes(item.topic)
        )
          text(turn, "pre", `sources: ${JSON.stringify(result.sources)}`);
        if (item.topic === "runner.run")
          text(turn, "div", `exit code: ${result.code}`);
      }
    } catch (error) {
      text(
        turn,
        "div",
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
    if (current !== generation) return;
    if (matchMedia("(pointer:fine)").matches)
      input.focus({ preventScroll: true });
    get("terminal").scrollIntoView({ block: "nearest" });
  }
  get("terminal").onsubmit = (e) => {
    e.preventDefault();
    void run(input.value);
  };
  const suggestions = get("suggestions");
  let choices: string[] = [],
    active = 0;
  function dismiss() {
    choices = [];
    active = 0;
    suggestions.hidden = true;
    suggestions.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function select(i: number) {
    active = (i + choices.length) % choices.length;
    for (const el of suggestions.children)
      el.setAttribute(
        "aria-selected",
        String(el === suggestions.children[active]),
      );
    input.setAttribute("aria-activedescendant", `option-${active}`);
    suggestions.children[active].scrollIntoView({ block: "nearest" });
  }
  function accept(i: number) {
    input.value = input.value.replace(/\S*$/, () => `${choices[i]} `);
    dismiss();
    input.focus();
  }
  input.oninput = () => {
    dismiss();
    if (!item || input.selectionStart !== input.value.length) return;
    const name = nameOf(item);
    choices = complete(input.value, [name], () => describe(draftFor(item)));
    if (item.book === "embed" || item.topic === "parse.safeParse")
      choices = choices.filter((choice) => choice !== "--help");
    if (!choices.length) return;
    for (const [i, value] of choices.entries()) {
      const el = text(suggestions, "div", value);
      el.id = `option-${i}`;
      el.setAttribute("role", "option");
      el.onmousedown = (e) => e.preventDefault();
      el.onclick = () => accept(i);
    }
    suggestions.hidden = false;
    input.setAttribute("aria-expanded", "true");
    select(0);
  };
  input.onblur = dismiss;
  input.onkeydown = (e) => {
    const delta = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (choices.length && e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      accept(active);
    }
    if (delta) {
      e.preventDefault();
      if (choices.length) select(active + delta);
      else {
        cursor = Math.max(0, Math.min(commands.length, cursor + delta));
        input.value = commands[cursor] ?? "";
      }
    }
  };

  render();
  return {
    back,
    destroy() {
      stopStream?.();
      cancelPrompt?.();
      generation++;
      for (const editor of editors) editor.destroy();
    },
  };
}
