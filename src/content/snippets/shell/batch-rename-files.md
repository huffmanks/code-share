---
title: Batch rename files
description: Rename multiple files in bulk using <code>zmv</code> or for loop with <code>mv</code>.
tags: ["batch", "files", "mv", "rename", "zmv"]
updatedAt: 2026-12-17 13:08:25
fragments:
  - filename: batch-rename-files_zmv
    label: zmv
    language: sh
    position: 0
    code: |
      # Requires zmv: autoload -Uz zmv
      # Add -n after zmv to preview changes without renaming files.
      # Matches: Untitled-0001_0001_image-01.jpg, Untitled-0001_0002_image-02.jpg
      # Output: image-01.jpg, image-02.jpg
      zmv 'Untitled-[0-9]##_[0-9]##_(*)' '$1'
  - filename: batch-rename-files_mv
    label: mv
    language: sh
    position: 1
    code: |
      # Matches: Untitled-0001_0001_image-01.jpg, Untitled-0001_0002_image-02.jpg
      # Output: image-01.jpg, image-02.jpg
      for f in Untitled-[0-9]*_[0-9]*_*; do mv -- "$f" "${f#*_*_}"; done
---
