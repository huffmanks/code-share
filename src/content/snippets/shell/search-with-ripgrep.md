---
title: Search with ripgrep
description:
  Search source files with ripgrep using globs, context, hidden files and output redirection.
tags: ["grep", "ripgrep", "search"]
updatedAt: 2026-11-28 19:11:34
fragments:
  - filename: search-with-ripgrep
    label: Command
    language: sh
    position: 0
    code: |
      # Include hidden files: --hidden
      # Line numbers: -n
      # Context: -C 5 (5 lines before and after each match)
      # Group results by filename: --heading
      # Include file types: *.astro, *.ts, *.tsx, *.md, *.mdx
      # Exclude files: -g '!{node_modules/**,dist/**}' (optional)
      # Search term: 'search term' (smart case by default)
      # Search directory: src
      # Output: output.txt
      rg --hidden -n -C 5 --heading -g '*.{astro,ts,tsx,md,mdx}' 'search term' src > output.txt
---
