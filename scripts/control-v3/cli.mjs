import { DEFAULT_OUT } from "./evidence.mjs";

export const DEFAULT_PHONE = "0901000003";

export const VIEWPORT_PRESETS = {
  desktop: { name: "desktop", width: 1920, height: 1080 },
};

function parseViewport(value) {
  const preset = VIEWPORT_PRESETS[value];
  if (preset) return preset;
  const match = value.match(/^(\d+)x(\d+)$/i);
  if (match) {
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width >= 200 && height >= 200)
      return { name: `${width}x${height}`, width, height };
  }
  throw new ControlError(
    '--viewport must be "desktop" or "<width>x<height>" (min 200x200)',
  );
}

export class ControlError extends Error {}

export function resolveTarget(target) {
  if (!target) {
    throw new ControlError(
      'a route path or screen name is required (e.g. "/sales", "/catalog", "/sign-in")',
    );
  }
  const entryPath = target.startsWith("/") ? target : `/${target}`;
  const slug =
    target.replace(/^\/+/, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || "home";
  return { slug, entryPath };
}

export function printHelp(stream = process.stdout) {
  stream.write(`control-v3: drive the running app through the repo's Playwright install.

Usage
  node scripts/control-v3.mjs doctor [--isolated] [--fresh] [--base-url <url>]
  node scripts/control-v3.mjs open <route> [--phone <phone>] [--click <testid>]... [--click-role <role> --name <text>]... [--fill <testid=value>]... [--fill-label <label=value>]... [--select <testid=value>]... [--option <text>]... [--press <key>]... [--expect-screen <name>] [--expect-heading <text>] [--expect-text <text>] [--expect-no-text <text>] [--allow-empty] [--viewport <preset|WxH>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs snapshot <route> [--phone <phone>] [--click <testid>]... [--click-role <role> --name <text>]... [--fill <testid=value>]... [--fill-label <label=value>]... [--select <testid=value>]... [--option <text>]... [--press <key>]... [--before] [--expect-screen <name>] [--expect-heading <text>] [--expect-text <text>] [--expect-no-text <text>] [--allow-empty] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs console <route> [--phone <phone>] [--click <testid>]... [--click-role <role> --name <text>]... [--fill <testid=value>]... [--fill-label <label=value>]... [--select <testid=value>]... [--option <text>]... [--press <key>]... [--expect-screen <name>] [--expect-heading <text>] [--expect-text <text>] [--expect-no-text <text>] [--allow-empty] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs network-log <route> [--phone <phone>] [--click <testid>]... [--click-role <role> --name <text>]... [--fill <testid=value>]... [--fill-label <label=value>]... [--select <testid=value>]... [--option <text>]... [--press <key>]... [--expect-screen <name>] [--expect-heading <text>] [--expect-text <text>] [--expect-no-text <text>] [--allow-empty] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs maintain [--viewport <preset|WxH>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs labels [--phone <phone>] [--simulate-mismatch <route>] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs measure [--interactions <list>] [--repetitions <n>] [--phone <phone>] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs session [--phone <phone>] [--viewport <preset|WxH>] [--out <dir>] [--isolated] [--fresh] [--base-url <url>] [--dry-run]
  node scripts/control-v3.mjs --help

Commands
  doctor       Probe the app, the browser, and the database schema, print one JSON report.
               Exit 0 when usable and no migration in drizzle/ is unapplied.
  open         Sign in as the given role phone (default ${DEFAULT_PHONE}) and navigate to <route>.
               Form verbs (--click, --fill, --select, --press) may follow; they apply in
               command-line order and the landed screen is read after the last one.
  snapshot     Navigate to <route>, drive it with the form verbs in command-line order, and write
               a PNG screenshot plus a JSON ARIA snapshot. --before writes <stem>.before.png
               before the first action, so the artifact pairs the action and the resulting state.
  console      Navigate to <route> and print the console messages and page errors it logged.
               Exit 1 when the page logged an error, because a correct screenshot is not a correct screen.
  network-log  Navigate to <route> and print every request that failed or answered 400 or worse.
               Exit 1 when there is one.
  maintain     Discover every screen the signed-in account's sidebar offers, open each in turn
               plus /sign-in, and report the screen it lands on. Exit 1 when a screen logs a page
               error or lands on no recognisable screen.
  labels       Open every sidebar destination and compare its declared label to the screen it
               lands on and the heading shown there. Exit 1 on a mismatch, so a renamed screen
               cannot drift from its label. Prints the WCAG 2.2 criteria it covers; label wording
               guidance is advisory and is not asserted. --simulate-mismatch <route> faults one
               label in the harness only, to prove the non-zero exit.
  measure      Time an interaction over at least 20 repetitions on seeded data and report p50
               and p75 in ms: sales-confirm (click Chốt đơn to the Đã chốt pill) and
               production-board (open /production to the visible board). Bands follow the
               published INP bars (good <= 200, needs improvement <= 500, poor above); only a
               sample past 1000 ms with no visible progress state, or past 10 s, fails the run.
               Creates its own orders through the API, so run it on disposable seeded state,
               not the imported dev database.
  session      Mint a dev session cookie for --phone and write storageState JSON (for agent-browser --state).

Every run of snapshot, console, network-log, labels, measure, and session writes
these files under --out:
  <stem>.json     the report that was printed, or session's storageState
  <stem>.exit     the process's own exit code, 0 or 1, with a trailing newline
  <stem>.png      the screenshot, snapshot only
The stem is <slug>-<command>[-<viewport>]-<stamp>, or session-<phone>[-<viewport>]-<stamp>.
A rerun adds a stem; nothing is overwritten.

Options
  --phone <phone>   Seeded dev phone for POST /api/dev/session (default ${DEFAULT_PHONE};
                    needs DEV_SEED_KEY from env or .dev.vars as x-seed-key;
                    pass "none" for anonymous /sign-in checks).
  --click <testid>  Repeatable. Click [data-testid="<testid>"] when its turn comes.
  --click-role <role> with --name <text>
                    Repeatable pair. Click the element with ARIA role <role> and
                    accessible name <text>; the --name must follow its --click-role.
                    Stable across reseeds: no testid, no coordinates, no tab order.
  --fill <testid=value>
                    Repeatable. Type <value> into [data-testid="<testid>"], replacing its content.
  --fill-label <label=value>
                    Repeatable. Type <value> into the field labelled <label>
                    (aria-label or <label> text), replacing its content.
  --select <testid=value>
                    Repeatable. Choose <value> in the <select> [data-testid="<testid>"].
  --select <testid> with --option <text>
                    Repeatable pair. Choose the visible option <text> in the
                    <select> [data-testid="<testid>"]; the --option must follow
                    its bare --select. Stable across reseeds: the option text,
                    not its database id.
  --press <key>     Repeatable. Press <key> ("Enter", "Tab", "Shift+Tab", "Escape", ...)
                    on the focused element.
  Actions apply in command-line order on every drive command; snapshot captures
  after the last one. With no action the drive behaves as before.
  --before          With an action, write <stem>.before.png before the first action, so the
                    artifact shows the action and the resulting state as a pair.
                    Snapshot only; --before requires --click or another action.
  --expect-screen <name>   Exit 1 when the landed screen name differs from <name>.
  --expect-heading <text>  Exit 1 when the main h1 differs from <text>.
  --expect-text <text>     Exit 1 when the page body does not contain <text>.
  --expect-no-text <text>  Exit 1 when the page body contains <text>; use it to reject
                           a refusal alert such as "Không có quyền".
                           Empty-state guard: exit 1 when the body shows "Chưa có dữ liệu"
                           unless --allow-empty is passed, an interactive action ran, or
                           --expect-text names it.
  --allow-empty     Permit "Chưa có dữ liệu" empty-state screens when inspecting an unpopulated route.
  --isolated        Boot an ephemeral isolated Vite/D1 server on a per-run
                    .cloudflare/state-control-<runId> directory (run id from
                    CONTROL_RUN_ID / RUN_ID, else a per-process id), so parallel
                    runs never share state; the directory is removed on exit
                    while .audit/ evidence survives. Never touches
                    .cloudflare/state or .cloudflare/state-e2e.
                    Also used automatically when :5173 is down and no base URL is set.
  --fresh           Wipe the run's state-control-<runId> directory before booting
                    the isolated server (implies --isolated; each run id starts
                    fresh by construction).
  --base-url <url>  Target a running server URL explicitly instead of :5173 or isolated auto-boot.
  --viewport <val>  Browser viewport preset ("desktop" 1920x1080 default, or "<width>x<height>").
  --out <dir>       Directory for this run's evidence, relative to the repo root
                    (default ${DEFAULT_OUT}). Written by snapshot, console, network-log,
                    labels, measure, and session; session's <stem>.json is its storageState.
  --interactions <list>
                    Measure only. Comma-separated pick from sales-confirm,production-board
                    (default both).
  --repetitions <n>
                    Measure only. How many times to time each interaction; 20 or more
                    (default 20). A percentile over fewer runs is noise.
  --simulate-mismatch <route>
                    Labels only. Fault the declared label of <route> in the harness only,
                    to prove the non-zero exit on a mismatch. Never touches product code.
  --dry-run         Print the execution plan in JSON without launching Chromium or writing files.
  -h, --help        Show help.
`);
}

export function parseArgs(rest, command) {
  const flags = new Set();
  const options = {
    phone: DEFAULT_PHONE,
    click: null,
    actions: [],
    pendingClickRole: null,
    pendingSelect: null,
    before: false,
    expectScreen: null,
    expectHeading: null,
    expectText: [],
    expectNoText: [],
    interactions: null,
    repetitions: null,
    simulateMismatch: null,
    out: null,
    baseUrl: null,
    isolated: false,
    fresh: false,
    allowEmpty: false,
    viewport: VIEWPORT_PRESETS.desktop,
    viewportGiven: false,
  };
  const positionals = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--dry-run") flags.add("dry-run");
    else if (arg === "--help" || arg === "-h") flags.add("help");
    else if (arg === "--phone") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError("--phone requires a phone number or 'none'");
      options.phone = next;
      i += 1;
    } else if (arg === "--click") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--click requires a data-testid value");
      if (options.click === null) options.click = next;
      options.actions.push({ type: "click", testid: next });
      i += 1;
    } else if (arg === "--click-role") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--click-role requires an ARIA role");
      if (options.pendingClickRole !== null) {
        throw new ControlError(
          `--click-role ${options.pendingClickRole} is missing its --name text`,
        );
      }
      options.pendingClickRole = next;
      i += 1;
    } else if (arg === "--name") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError("--name requires the accessible name text");
      if (options.pendingClickRole === null)
        throw new ControlError("--name needs a preceding --click-role");
      options.actions.push({
        type: "click-role",
        role: options.pendingClickRole,
        name: next,
      });
      options.pendingClickRole = null;
      i += 1;
    } else if (arg === "--fill") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--fill requires testid=value");
      const cut = next.indexOf("=");
      if (cut <= 0) throw new ControlError("--fill requires testid=value");
      options.actions.push({
        type: "fill",
        testid: next.slice(0, cut),
        value: next.slice(cut + 1),
      });
      i += 1;
    } else if (arg === "--fill-label") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--fill-label requires label=value");
      const cut = next.indexOf("=");
      if (cut <= 0) throw new ControlError("--fill-label requires label=value");
      options.actions.push({
        type: "fill-label",
        label: next.slice(0, cut),
        value: next.slice(cut + 1),
      });
      i += 1;
    } else if (arg === "--select") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError(
          "--select requires testid=value or a bare testid with --option",
        );
      const cut = next.indexOf("=");
      if (cut > 0) {
        options.actions.push({
          type: "select",
          testid: next.slice(0, cut),
          value: next.slice(cut + 1),
        });
      } else {
        if (options.pendingSelect !== null) {
          throw new ControlError(
            `--select ${options.pendingSelect} is missing its --option text`,
          );
        }
        options.pendingSelect = next;
      }
      i += 1;
    } else if (arg === "--option") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError("--option requires the visible option text");
      if (options.pendingSelect === null) {
        throw new ControlError(
          "--option needs a preceding bare --select testid",
        );
      }
      options.actions.push({
        type: "select",
        testid: options.pendingSelect,
        option: next,
      });
      options.pendingSelect = null;
      i += 1;
    } else if (arg === "--press") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError(
          '--press requires a key ("Enter", "Tab", "Escape", ...)',
        );
      options.actions.push({ type: "press", key: next });
      i += 1;
    } else if (arg === "--before") {
      options.before = true;
    } else if (arg === "--expect-screen") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError("--expect-screen requires a screen name");
      options.expectScreen = next;
      i += 1;
    } else if (arg === "--expect-heading") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError("--expect-heading requires heading text");
      options.expectHeading = next;
      i += 1;
    } else if (arg === "--expect-text") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--expect-text requires text");
      options.expectText.push(next);
      i += 1;
    } else if (arg === "--expect-no-text") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--expect-no-text requires text");
      options.expectNoText.push(next);
      i += 1;
    } else if (arg === "--viewport") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError(
          '--viewport requires "desktop" or "<width>x<height>"',
        );
      options.viewport = parseViewport(next);
      options.viewportGiven = true;
      i += 1;
    } else if (arg === "--interactions") {
      const next = rest[i + 1];
      if (!next)
        throw new ControlError(
          "--interactions requires a comma-separated list",
        );
      options.interactions = next;
      i += 1;
    } else if (arg === "--repetitions") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--repetitions requires a number");
      const count = Number(next);
      if (!Number.isInteger(count))
        throw new ControlError("--repetitions requires a whole number");
      options.repetitions = count;
      i += 1;
    } else if (arg === "--simulate-mismatch") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--simulate-mismatch requires a route");
      options.simulateMismatch = next;
      i += 1;
    } else if (arg === "--allow-empty") {
      options.allowEmpty = true;
    } else if (arg === "--isolated") {
      options.isolated = true;
    } else if (arg === "--fresh") {
      options.fresh = true;
      options.isolated = true;
    } else if (arg === "--base-url") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--base-url requires a URL");
      let parsed;
      try {
        parsed = new URL(next);
      } catch {
        throw new ControlError(`--base-url is not a valid URL: ${next}`);
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new ControlError("--base-url must use http:// or https://");
      }
      options.baseUrl = next.replace(/\/+$/, "");
      i += 1;
    } else if (arg === "--out") {
      const next = rest[i + 1];
      if (!next) throw new ControlError("--out requires a directory");
      options.out = next;
      i += 1;
    } else if (arg.startsWith("-")) {
      throw new ControlError(
        `unknown option "${arg}" — run "node scripts/control-v3.mjs ${command} --help"`,
      );
    } else {
      positionals.push(arg);
    }
  }
  if (options.pendingClickRole !== null) {
    throw new ControlError(
      `--click-role ${options.pendingClickRole} requires its --name text`,
    );
  }
  if (options.pendingSelect !== null) {
    throw new ControlError(
      `--select ${options.pendingSelect} requires its --option text`,
    );
  }
  if (options.isolated && options.baseUrl !== null) {
    throw new ControlError(
      "--isolated and --fresh cannot be combined with --base-url",
    );
  }
  return { flags, options, positionals };
}
