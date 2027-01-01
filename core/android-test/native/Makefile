CXX ?= g++
CXXFLAGS := -std=c++20 -Wall -Wextra -Wpedantic -Werror -O2
RUNTIME := ../../android/runtime/src/main/cpp
OUT := .build
COMMON := ../../common/src
YYJSON := ../../../builder/.deps/src/yyjson-0.12.0/src
WIRE := $(RUNTIME)/muon_android_wire.cpp $(COMMON)/muon_json_helpers.cpp $(COMMON)/rpc/muon_rpc.cpp $(COMMON)/plugins/muon_type_metadata.cpp

.PHONY: test clean
test: $(OUT)/utf-test $(OUT)/environment-test $(OUT)/wire-test $(OUT)/files-test
	$(OUT)/utf-test
	$(OUT)/environment-test
	$(OUT)/wire-test
	$(OUT)/files-test

$(OUT)/utf-test: muon_android_utf_test.cpp $(RUNTIME)/muon_android_utf.cpp $(RUNTIME)/muon_android_utf.h
	mkdir -p $(OUT)
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) muon_android_utf_test.cpp $(RUNTIME)/muon_android_utf.cpp -o $@

RPC := $(COMMON)/rpc/muon_rpc.cpp $(COMMON)/rpc/muon_rpc_host.cpp \
       $(COMMON)/plugins/muon_plugin_policy.cpp $(COMMON)/plugins/muon_type_metadata.cpp \
       $(COMMON)/config/muon_glob.cpp

$(OUT)/environment-test: muon_android_environment_test.cpp $(RUNTIME)/muon_android_environment.h $(RPC)
	mkdir -p $(OUT)
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) -I$(COMMON) -I../../../sdk/include $(filter %.cpp,$^) -o $@

$(YYJSON)/yyjson.c:
	bash ../../../builder/build_yyjson.sh

$(OUT)/yyjson.o: $(YYJSON)/yyjson.c
	mkdir -p $(OUT)
	$(CC) -std=c99 -O2 -c $< -o $@

$(OUT)/wire-test: muon_android_wire_test.cpp $(WIRE) $(RUNTIME)/muon_android_wire.h $(OUT)/yyjson.o
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) -I$(COMMON) -I../../../sdk/include -I$(YYJSON) $(filter %.cpp %.o,$^) -o $@

clean:
	rm -rf $(OUT)

$(OUT)/files-test: muon_android_files_test.cpp $(RUNTIME)/muon_android_utf.cpp $(RUNTIME)/muon_android_files.cpp $(RUNTIME)/muon_android_files.h $(WIRE) $(OUT)/yyjson.o
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) -I$(COMMON) -I../../../sdk/include -I$(YYJSON) $(filter %.cpp %.o,$^) -Wl,--wrap=write -o $@

.PHONY: watch-test
test: watch-test
watch-test: $(OUT)/watch-test
	$(OUT)/watch-test

$(OUT)/watch-test: muon_android_file_watch_test.cpp $(RUNTIME)/muon_android_file_watch.cpp $(RUNTIME)/muon_android_file_watch.h
	mkdir -p $(OUT)
	$(CXX) $(CXXFLAGS) -pthread -I$(RUNTIME) -I../../../deps/cardio/include $(filter %.cpp,$^) -o $@
