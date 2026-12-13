# Brings the loopback interface up inside a new network namespace (PCFA-10, AUD09-N06 and N07). Run by
# tools/browser-security.mjs as the first command inside `unshare -n` (or `unshare -rn`). The namespace has no other
# interface and no route, so nothing started in it can reach any host but localhost. Standard library only.
import fcntl, socket, struct, sys
SIOCGIFFLAGS, SIOCSIFFLAGS, IFF_UP = 0x8913, 0x8914, 0x1
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
r = fcntl.ioctl(s, SIOCGIFFLAGS, struct.pack("16s", b"lo") + b"\0" * 16)
flags = struct.unpack("16sH", r[:18])[1] | IFF_UP
fcntl.ioctl(s, SIOCSIFFLAGS, struct.pack("16sH", b"lo", flags) + b"\0" * 14)
others = [l.split(":")[0].strip() for l in open("/proc/net/dev").read().splitlines()[2:] if l.split(":")[0].strip() != "lo"]
if others: print("netns-lo: unexpected interfaces " + ",".join(others), file=sys.stderr); sys.exit(4)
