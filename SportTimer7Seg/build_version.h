#ifndef BUILD_VERSION_H
#define BUILD_VERSION_H

// Build version macro in hex. The upload helper script updates this value automatically.
// Starts at 0x0000 and increments (mod 0x10000) each time the upload script runs.
#define BUILD_VERSION 0x0002

// SY. 2026-Dec-16 Fixed the solding wire losing connection issue

#endif // BUILD_VERSION_H

