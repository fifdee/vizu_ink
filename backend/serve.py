"""Run HTTP and the durable commerce worker together on a Railway web service."""
import os
import signal
import subprocess
import sys
import time


def main():
    processes = []
    stopping = False

    def stop(*args):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        processes.append(subprocess.Popen([sys.executable, 'manage.py', 'commerce_worker']))
        processes.append(subprocess.Popen([
            sys.executable, '-m', 'gunicorn', 'mockup_generator.wsgi:application',
            '--bind', f"0.0.0.0:{os.environ.get('PORT', '8000')}",
            '--workers', '2', '--threads', '4', '--timeout', '120',
        ]))
        while not stopping and all(process.poll() is None for process in processes):
            time.sleep(1)
        return 0 if stopping else 1
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
        deadline = time.monotonic() + 25
        for process in processes:
            try:
                process.wait(timeout=max(0, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    sys.exit(main())
