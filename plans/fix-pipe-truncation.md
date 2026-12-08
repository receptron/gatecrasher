# Piped output cut off at the pipe buffer

Issue: #7

## Cause

The entry point called `process.exit(code)` as soon as `main` resolved. Writes to a file are
synchronous, but writes to a pipe are asynchronous on macOS and Windows (synchronous on Linux), so
whatever was still queued past the pipe buffer was dropped. Every command was affected; the exit code
was still correct, so nothing signalled the loss.

## Fix

Set `process.exitCode` instead of calling `process.exit()`. Node exits once the event loop is
empty, which includes the pending stdout writes. Nothing else in the CLI keeps the loop alive (the
`git diff` child in `cells --base` has finished before `main` resolves), so the process still ends
promptly.

Draining the queue exposes one thing `process.exit()` used to hide: when the reader closes early
(`| head`), the pending write fails with `EPIPE`, which as an unhandled stream error crashed the CLI
with exit code 1. The entry point now ignores `EPIPE` and `ERR_STREAM_DESTROYED` on stdout and stderr
(`src/node/closedReader.ts`) and keeps the command's own exit code; any other stream error still
throws. The handlers are attached only when the file runs as the CLI, so importing `main` does not
touch the host process's streams.

Rejected: waiting for the write callback before `exit()` (more code for the same result), and
synchronous `fs.writeSync(1, …)` (needs separate handling of `EAGAIN` / `EPIPE` on non-blocking pipes).

## Test

`test/test_pipe.ts` starts the CLI as a child process with stdout piped, has it render a report four
times the pipe buffer, and compares the bytes received with the in-process output. It closes the
reader after the first chunk of a larger report and expects exit code 0 and an empty stderr, checks
that the usage (64), invalid (1) and uncovered (2) exit codes still arrive through a pipe, and covers
`isClosedReaderError` in both directions. On Linux the old code also passes
the large-output test, because pipes are synchronous there; the macOS and Windows jobs of the CI
matrix are the ones that would catch that regression.
