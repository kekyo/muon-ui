/* muon - A multi-platform framework for building native applications with web technologies
 * Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
 * Under MIT.
 * https://github.com/kekyo/muon-ui
 */
#include <android/asset_manager_jni.h>
#include "muon_android_service_source.h"
#include "muon_android_jni_utf.h"
#include <exception>

extern "C" JNIEXPORT jbyteArray JNICALL Java_dev_muon_runtime_MuonServiceSourceTest_read(
    JNIEnv* env, jclass, jobject assets, jstring filename) {
  try {
    const auto source = ReadMuonAndroidServiceSource(AAssetManager_fromJava(env, assets),
        MuonAndroidReadJavaString(env, filename));
    const auto output = env->NewByteArray(static_cast<jsize>(source.size()));
    if (output) env->SetByteArrayRegion(output, 0, static_cast<jsize>(source.size()),
        reinterpret_cast<const jbyte*>(source.data()));
    return output;
  } catch (const std::exception& error) {
    env->ThrowNew(env->FindClass("java/io/IOException"), error.what());
    return nullptr;
  }
}

// Reuse the real service host with an instrumentation owner that holds the
// Android executor and timer callbacks until the test delivers them.
extern "C" jlong Java_dev_muon_runtime_MuonServiceProcess_nativeCreate(
    JNIEnv*, jclass, jobject, jobject, jobjectArray, jobjectArray, jobjectArray, jobjectArray,
    jobjectArray, jbooleanArray, jintArray, jobjectArray, jobjectArray, jstring, jstring, jstring);

extern "C" JNIEXPORT jlong JNICALL Java_dev_muon_runtime_MuonServiceSourceTest_createHost(
    JNIEnv* env, jclass type, jobject owner, jobject assets, jobjectArray ids, jobjectArray runtimes,
    jobjectArray libraries, jobjectArray directories, jobjectArray policies, jbooleanArray autostarts,
    jintArray overrides, jobjectArray configurations, jobjectArray grants, jstring plugins) {
  return Java_dev_muon_runtime_MuonServiceProcess_nativeCreate(env, type, owner, assets, ids, runtimes,
      libraries, directories, policies, autostarts, overrides, configurations, grants, plugins,
      env->NewStringUTF(""), env->NewStringUTF(""));
}
