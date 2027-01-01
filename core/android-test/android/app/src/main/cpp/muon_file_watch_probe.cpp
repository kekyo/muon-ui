/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include <jni.h>
#include <array>
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <string>
#include <sys/inotify.h>
#include <sys/ioctl.h>
#include <unistd.h>

static void Fail(JNIEnv* env, int error) {
  env->ThrowNew(env->FindClass("java/io/IOException"), strerror(error));
}

extern "C" JNIEXPORT jint JNICALL Java_dev_muon_runtime_MuonFilesystemWatchTest_openReference(
    JNIEnv* env, jclass, jstring directory) {
  const char* path = env->GetStringUTFChars(directory, nullptr);
  if (!path) return -1;
  const int fd = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
  const int watch = fd < 0 ? -1 : inotify_add_watch(fd, path, IN_MOVED_FROM | IN_MOVED_TO | IN_CREATE);
  const int error = errno;
  env->ReleaseStringUTFChars(directory, path);
  if (watch < 0) {
    if (fd >= 0) close(fd);
    Fail(env, error);
    return -1;
  }
  return fd;
}

extern "C" JNIEXPORT jint JNICALL Java_dev_muon_runtime_MuonFilesystemWatchTest_queuedBytes(
    JNIEnv* env, jclass, jint fd) {
  int bytes = 0;
  if (ioctl(fd, FIONREAD, &bytes) < 0) Fail(env, errno);
  return bytes;
}

extern "C" JNIEXPORT jboolean JNICALL Java_dev_muon_runtime_MuonFilesystemWatchTest_droppedMarker(
    JNIEnv* env, jclass, jint fd) {
  bool overflow = false;
  alignas(inotify_event) std::array<char, 16 * 1024> buffer;
  for (;;) {
    const auto size = read(fd, buffer.data(), buffer.size());
    if (size < 0 && errno == EINTR) continue;
    if (size < 0 && errno == EAGAIN) return overflow;
    if (size <= 0) { Fail(env, size < 0 ? errno : EIO); return false; }
    for (size_t offset = 0; offset < static_cast<size_t>(size);) {
      const auto* event = reinterpret_cast<const inotify_event*>(buffer.data() + offset);
      offset += sizeof(inotify_event) + event->len;
      if (event->mask & IN_Q_OVERFLOW) overflow = true;
      if (event->len && strcmp(event->name, "lost-event") == 0) return false;
    }
  }
}

extern "C" JNIEXPORT void JNICALL Java_dev_muon_runtime_MuonFilesystemWatchTest_touchInvalidName(
    JNIEnv* env, jclass, jstring directory) {
  const auto* path = env->GetStringUTFChars(directory, nullptr);
  if (!path) return;
  const auto filename = std::string(path) + "/invalid-\xff";
  env->ReleaseStringUTFChars(directory, path);
  const int fd = open(filename.c_str(), O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC, 0600);
  if (fd < 0) { Fail(env, errno); return; }
  close(fd);
  if (unlink(filename.c_str()) < 0) Fail(env, errno);
}
