// muon - common runtime driver for Linux, macOS and iOS.
#include <cstdio>

int run_rpc();
int run_rpc_portable();
int run_traffic_bridge();
int run_plugin_runtime_core();

int main() {
  if (run_rpc() || run_rpc_portable() || run_traffic_bridge() ||
      run_plugin_runtime_core()) {
    return 1;
  }
  std::puts("Muon RPC, FFI and plugin runtime passed");
  return 0;
}
