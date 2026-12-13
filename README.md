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


## Master prompt in cloud sessions

In a cloud session the button can't see what you typed in the prompt box. Send `/master-prompt <your draft>` instead: the rewrite lands in the prompt box, or is shown in the reply if the box can't take it.
