/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */

#include "services/muon_service_process.h"

#include <cerrno>
#include <filesystem>
#include <fcntl.h>
#include <memory>
#include <utility>
#include <vector>
#include <spawn.h>
#include <system_error>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>
#if defined(__APPLE__)
#include <crt_externs.h>
#endif

static void CheckSpawn(int error) {
  if (error) throw std::system_error(error, std::generic_category(), "spawn muon-service-host");
}

struct MacServiceProcess {
  int channel = -1;
  pid_t pid = -1;

  void Close() {
    if (channel >= 0) close(std::exchange(channel, -1));
  }

  ~MacServiceProcess() { Close(); }
};

static auto Detach(const std::shared_ptr<MacServiceProcess>& process) -> cardio::promise<void> {
  process->Close();
  return cardio::promises::start_new([pid = std::exchange(process->pid, -1)] {
    if (pid <= 0) return;
    int status = 0;
    while (waitpid(pid, &status, 0) < 0) {
      if (errno == EINTR) continue;
      if (errno == ECHILD) return;
      throw std::system_error(errno, std::generic_category(), "wait for muon-service-host");
    }
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0)
      throw std::runtime_error("muon-service-host failed");
  });
}

static auto Spawn(MuonServiceProcessOptions& options) -> std::shared_ptr<MacServiceProcess> {
  for (const auto* path : {&options.executable, &options.registry, &options.endpoint, &options.data_root}) {
    if (!std::filesystem::path(*path).is_absolute() || path->find('\0') != std::string::npos)
      throw std::invalid_argument("Expected an absolute service host path");
  }
  const auto process = std::make_shared<MacServiceProcess>();
  int sockets[2];
  if (socketpair(AF_UNIX, SOCK_STREAM, 0, sockets) != 0) CheckSpawn(errno);
  process->channel = sockets[0];
  MacServiceProcess child;
  child.channel = sockets[1];
  if (fcntl(sockets[0], F_SETFD, FD_CLOEXEC) < 0 ||
      fcntl(sockets[0], F_SETFL, O_NONBLOCK) < 0) CheckSpawn(errno);

  // The inherited channel carries readiness and is also the lifetime guard.
  // EOF lets the child drain even if its browser process died unexpectedly.
  posix_spawn_file_actions_t actions;
  CheckSpawn(posix_spawn_file_actions_init(&actions));
  const auto release = std::unique_ptr<posix_spawn_file_actions_t, int (*)(posix_spawn_file_actions_t*)>(
      &actions, &posix_spawn_file_actions_destroy);
  CheckSpawn(posix_spawn_file_actions_adddup2(&actions, child.channel, STDIN_FILENO));
  CheckSpawn(posix_spawn_file_actions_adddup2(&actions, child.channel, STDOUT_FILENO));
  CheckSpawn(posix_spawn_file_actions_addclose(&actions, child.channel));
  posix_spawnattr_t attributes;
  CheckSpawn(posix_spawnattr_init(&attributes));
  const auto cleanup = std::unique_ptr<posix_spawnattr_t, int (*)(posix_spawnattr_t*)>(
      &attributes, &posix_spawnattr_destroy);
#if defined(__APPLE__)
  CheckSpawn(posix_spawnattr_setflags(&attributes, POSIX_SPAWN_CLOEXEC_DEFAULT));
  CheckSpawn(posix_spawn_file_actions_addinherit_np(&actions, STDERR_FILENO));
  auto** environment = *_NSGetEnviron();
#else
  auto** environment = environ;
#endif
  std::string arguments[] = {options.executable, "--config", options.registry,
      "--endpoint", options.endpoint, "--data-root", options.data_root, "--bootstrap", "stdin"};
  std::vector<char*> values;
  for (auto& argument : arguments) values.push_back(argument.data());
  values.push_back(nullptr);
  CheckSpawn(posix_spawn(&process->pid, options.executable.c_str(), &actions,
                         &attributes, values.data(), environment));
  return process;
}

auto LaunchMuonServiceProcess(MuonServiceProcessOptions options, cardio::cancellation cancellation)
    -> cardio::promise<MuonServiceProcess> {
  cancellation.throw_if_cancellation_requested();
  auto process = Spawn(options);
  std::exception_ptr failure;
  try {
    std::string message;
    while (message.find('\n') == std::string::npos && message.size() < 1024) {
      co_await cardio::from_fd(process->channel, cardio::fd_event::read, cancellation);
      char bytes[128];
      const auto count = read(process->channel, bytes, sizeof(bytes));
      if (count < 0 && (errno == EINTR || errno == EAGAIN)) continue;
      if (count <= 0) throw std::runtime_error("Service host exited before readiness");
      message.append(bytes, static_cast<size_t>(count));
    }
    if (message != "{\"ready\":true}\n")
      throw std::runtime_error("Unexpected service host readiness response");
  } catch (...) { failure = std::current_exception(); }
  if (failure) {
    co_await Detach(process);
    std::rethrow_exception(failure);
  }
  co_return MuonServiceProcess{[process] { return Detach(process); }};
}
