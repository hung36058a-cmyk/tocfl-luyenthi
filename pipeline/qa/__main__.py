"""python -E -s -m pipeline.qa build|check"""
import sys

cmd = sys.argv[1] if len(sys.argv) > 1 else ""
if cmd == "build":
    from .build import build
    build()
elif cmd == "check":
    from .check import main
    sys.exit(main())
else:
    sys.exit("usage: python -E -s -m pipeline.qa build|check")
