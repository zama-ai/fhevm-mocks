---
freshSubagent: false
---

Judge PKGFR-03.4 on the `required` and `excluded` lists of `npm-manifest.json#packageJson` that your task changed.

1. When your task changed none of these lists, report "PKGFR-03.4: nothing in scope" and stop.
2. Take each field that your task added to or removed from one of these lists. It is a case when the change made a
   PKGFR-03.1 or PKGFR-03.2 finding go away and the user did not ask for the change. When you cannot tell why the list
   changed, ask the user.

Report one line per case, "PKGFR-03.4 packageJson.<kind>.<list>: <field>", or "PKGFR-03.4 holds" when you find none.
