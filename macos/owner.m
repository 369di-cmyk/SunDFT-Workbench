// Read-only Darwin process identity for project writer locks and the task library.
#import <Foundation/Foundation.h>
#include <errno.h>
#include <libproc.h>
#include <signal.h>
#include <sys/sysctl.h>
#include <unistd.h>
#include <uuid/uuid.h>

static NSDictionary *inspect(pid_t pid, NSString *host, NSString *boot, BOOL full) {
    struct proc_bsdinfo first = {0}, last = {0};
    if (proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &first, sizeof first) != sizeof first) {
        BOOL gone = kill(pid, 0) < 0 && errno == ESRCH;
        return @{@"pid": @(pid), @"status": gone ? @"dead" : @"unknown"};
    }
    unsigned long long born = first.pbi_start_tvsec * 1000000ULL + first.pbi_start_tvusec;
    NSMutableDictionary *row = [@{@"pid": @(pid), @"status": @"alive",
        @"creationFileTime": [NSString stringWithFormat:@"%llu", born]} mutableCopy];
    if (!full) return row;
    // The task host only needs ownership of its own account's processes.
    if (first.pbi_uid != getuid()) return @{@"pid": @(pid), @"status": @"unknown"};
    char executable[PROC_PIDPATHINFO_MAXSIZE];
    if (proc_pidpath(pid, executable, sizeof executable) <= 0) return @{@"status": @"unknown"};
    int mib[] = {CTL_KERN, KERN_PROCARGS2, pid};
    size_t size = 0;
    if (sysctl(mib, 3, NULL, &size, NULL, 0) || size <= sizeof(int) || size > 2*1024*1024)
        return @{@"status": @"unknown"};
    NSMutableData *data = [NSMutableData dataWithLength:size];
    if (sysctl(mib, 3, data.mutableBytes, &size, NULL, 0)) return @{@"status": @"unknown"};
    int argc = 0; memcpy(&argc, data.bytes, sizeof argc);
    const char *p = (const char *)data.bytes + sizeof argc, *end = (const char *)data.bytes + size;
    while (p < end && *p) ++p;
    while (p < end && !*p) ++p;
    NSMutableArray *args = [NSMutableArray array];
    for (int i=0; i<argc && p<end; ++i) {
        size_t n = strnlen(p, end-p);
        if (p+n >= end) return @{@"status": @"unknown"};
        NSString *s = [[NSString alloc] initWithBytes:p length:n encoding:NSUTF8StringEncoding];
        if (s == nil) return @{@"status": @"unknown"};
        [args addObject:s]; p += n+1;
    }
    if (args.count != argc || !args.count || proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &last, sizeof last) != sizeof last ||
        last.pbi_start_tvsec != first.pbi_start_tvsec || last.pbi_start_tvusec != first.pbi_start_tvusec)
        return @{@"status": @"unknown"};
    NSISO8601DateFormatter *format = [NSISO8601DateFormatter new];
    [row addEntriesFromDictionary:@{@"hostId":host, @"bootId":boot, @"userId":@(first.pbi_uid).stringValue,
        @"startedAt":[format stringFromDate:[NSDate dateWithTimeIntervalSince1970:born/1000000.0]],
        @"executableIdentity":@(executable), @"argv":args,
        @"commandLine": [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:args options:0 error:nil] encoding:NSUTF8StringEncoding]}];
    return row;
}
int main(int argc, const char **argv) {
    @autoreleasepool {
        uuid_t id; uuid_string_t machine; struct timespec wait = {1,0};
        char boot[128] = {0}; size_t len = sizeof boot;
        if (argc < 2 || gethostuuid(id, &wait) || sysctlbyname("kern.bootsessionuuid",boot,&len,NULL,0)) return 1;
        uuid_unparse_lower(id,machine);
        NSString *host = @(machine), *bootId = @(boot), *action = @(argv[1]);
        NSMutableDictionary *reply = [@{@"hostId":host, @"bootId":bootId} mutableCopy];
        if ([action isEqualToString:@"writer-owners"]) {
            NSMutableArray *rows = [NSMutableArray array];
            for (int i=2; i<argc; i++) [rows addObject:inspect(atoi(argv[i]),host,bootId,NO)];
            reply[@"processes"] = rows;
            reply[@"computerName"] = @"darwin";
        } else if ([action isEqualToString:@"inspect"] && argc == 3) {
            reply = [inspect(atoi(argv[2]),host,bootId,YES) mutableCopy];
        } else if (![action isEqualToString:@"host"]) return 1;
        NSData *out = [NSJSONSerialization dataWithJSONObject:reply options:0 error:nil];
        if (!out || fwrite(out.bytes,1,out.length,stdout) != out.length) return 1;
        return 0;
    }
}
