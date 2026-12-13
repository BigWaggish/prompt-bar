# prompt-bar

A bar above the Claude Code prompt: context used (as a token count, e.g. `140.9k`), 5-hour and 7-day usage-limit rings, a prompt-cache timer, and a Master prompt button that tightens your draft.

## Install

At the prompt of a terminal session:

```
/plugin install prompt-bar --marketplace BigWaggish/prompt-bar
```

From a shell:

```
claude plugin install prompt-bar --marketplace BigWaggish/prompt-bar
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `BigWaggish/prompt-bar`, then Add plugin.


## Master prompt in the desktop and mobile apps

These apps draw their own prompt box, which plugins can't read. So there the bar shows a small field next to the button: type your draft in it and press ✦ Master prompt (or Enter), and the rewrite lands in the prompt box, ready to send.
