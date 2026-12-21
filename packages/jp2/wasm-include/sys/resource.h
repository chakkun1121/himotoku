// OpenJPEG uses getrusage only for optional elapsed CPU time diagnostics.
#include <sys/time.h>
struct rusage { struct timeval ru_utime, ru_stime; };
static inline int getrusage(int who, struct rusage *r) { (void)who; *r = (struct rusage){0}; return 0; }
