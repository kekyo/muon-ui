CXX ?= g++
CXXFLAGS := -std=c++20 -Wall -Wextra -Wpedantic -Werror -O2
RUNTIME := ../../android/runtime/src/main/cpp
OUT := .build

.PHONY: test clean
test: $(OUT)/utf-test $(OUT)/environment-test
	$(OUT)/utf-test
	$(OUT)/environment-test

$(OUT)/utf-test: muon_android_utf_test.cpp $(RUNTIME)/muon_android_utf.cpp $(RUNTIME)/muon_android_utf.h
	mkdir -p $(OUT)
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) muon_android_utf_test.cpp $(RUNTIME)/muon_android_utf.cpp -o $@

COMMON := ../../common/src
RPC := $(COMMON)/rpc/muon_rpc.cpp $(COMMON)/rpc/muon_rpc_host.cpp \
       $(COMMON)/plugins/muon_plugin_policy.cpp $(COMMON)/plugins/muon_type_metadata.cpp \
       $(COMMON)/config/muon_glob.cpp

$(OUT)/environment-test: muon_android_environment_test.cpp $(RUNTIME)/muon_android_environment.h $(RPC)
	mkdir -p $(OUT)
	$(CXX) $(CXXFLAGS) -I$(RUNTIME) -I$(COMMON) -I../../../sdk/include $(filter %.cpp,$^) -o $@

clean:
	rm -rf $(OUT)
