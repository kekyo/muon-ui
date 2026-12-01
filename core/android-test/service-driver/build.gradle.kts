plugins { id("com.android.application") }

android {
    namespace = "dev.muon.servicefixture"
    compileSdk = 37
    buildToolsVersion = "36.0.0"
    ndkVersion = "29.0.14206865"
    defaultConfig {
        applicationId = "dev.muon.servicefixture"
        minSdk = 24
        targetSdk = 37
        versionCode = 1
        versionName = "0.0.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        ndk { abiFilters.addAll(listOf("arm64-v8a", "x86_64")) }
        externalNativeBuild { cmake { arguments += "-DANDROID_STL=c++_shared" } }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    sourceSets {
        getByName("main").java.directories.add("../../android/runtime/src/main/java")
        getByName("main").assets.directories.add("build/web")
        getByName("main").assets.directories.add("build/framework")
    }
    externalNativeBuild { cmake { path = file("src/main/cpp/CMakeLists.txt"); version = "4.1.2" } }
}

dependencies {
    androidTestImplementation("androidx.test:core:1.7.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("junit:junit:4.13.2")
    implementation("androidx.core:core:1.19.0")
    implementation("androidx.webkit:webkit:1.17.0")
}

val buildServiceWeb by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("npm", "exec", "--", "vite", "build", "--config", "service-driver/vite.config.ts")
}
val buildRuntimeRenderer by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("npm", "run", "build:js", "--workspace", "muon-android")
}
val copyRuntimeRenderer by tasks.registering(Copy::class) {
    dependsOn(buildRuntimeRenderer)
    from("../../android/dist/renderer/renderer.js")
    into("build/framework/muon")
}
val buildQuickJsService by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("node", "../../sdk/scripts/build-service-runtime-fixture.mjs",
        "service-driver/build/framework/muon/services/quickjs.js")
}
val buildStateService by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("node", "../../sdk/scripts/build-service-runtime-fixture.mjs",
        "service-driver/build/framework/muon/services/stateQuick.js", "--entry", "../../sdk/examples/services/state.ts")
}
val buildHttpService by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("node", "../../sdk/scripts/build-service-runtime-fixture.mjs",
        "service-driver/build/framework/muon/services/httpQuick.js", "--entry", "../../sdk/examples/services/http.ts")
}
val buildListenerService by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir.parentFile)
    commandLine("node", "../../sdk/scripts/build-service-runtime-fixture.mjs",
        "service-driver/build/framework/muon/services/listenQuick.js", "--entry", "../../sdk/examples/services/server.ts")
}
tasks.named("preBuild") { dependsOn(":app:buildNativeDependencies", buildServiceWeb, copyRuntimeRenderer, buildQuickJsService, buildStateService, buildHttpService, buildListenerService) }

val sourceTestAssets = layout.buildDirectory.dir("service-source-test-assets")
val generateServiceSourceAssets by tasks.registering {
    val runtime = file("src/main/assets/muon/services/quickjs-fault.js")
    inputs.file(runtime)
    outputs.dir(sourceTestAssets)
    doLast {
        val directory = sourceTestAssets.get().asFile.apply { mkdirs() }
        val limit = 8 * 1024 * 1024
        val tail = "日本語😀\u0000tail".toByteArray(Charsets.UTF_8)
        val bytes = ByteArray(limit) { 32 }
        tail.copyInto(bytes, limit - tail.size)
        directory.resolve("source-runtime.js").outputStream().use { output ->
            output.write("/*日本語\u0000😀*/\n".toByteArray(Charsets.UTF_8))
            runtime.inputStream().use { it.copyTo(output) }
        }
        directory.resolve("source-limit.js").writeBytes(bytes)
        directory.resolve("source-large.js").writeBytes(bytes.copyOf(limit + 1))
        directory.resolve("source-bad.js").writeBytes(byteArrayOf(0xc0.toByte(), 0x80.toByte()))
    }
}
android.sourceSets.getByName("androidTest").assets.directories.add(sourceTestAssets.get().asFile.path)
tasks.named("preBuild") { dependsOn(generateServiceSourceAssets) }
