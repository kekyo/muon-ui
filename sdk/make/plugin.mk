# muon native plugin build. Include from an application-owned Makefile.
# Set SOURCES, OUTPUT and optionally LANGUAGE=c and CARDIO=0.
LANGUAGE ?= c++
CARDIO ?= $(if $(filter c,$(LANGUAGE)),0,1)
MUON_PACKAGE := $(if $(filter 1,$(CARDIO)),muon-plugin-cardio,muon-plugin)
MUON_COMPILER := $(if $(filter c,$(LANGUAGE)),$(CC),$(CXX))
MUON_STANDARD := $(if $(filter c,$(LANGUAGE)),c99,c++20)
MUON_CFLAGS := $(shell pkg-config --cflags $(MUON_PACKAGE))
MUON_LIBS := $(shell pkg-config --libs $(MUON_PACKAGE))
comma := ,
MUON_LOADER_FLAGS := $(if $(findstring windows-,$(MUON_TARGET)),,-Wl$(comma)-soname$(comma)$(notdir $(OUTPUT)) -Wl$(comma)-rpath$(comma)'$$ORIGIN')
ifneq ($(filter macos-%,$(MUON_TARGET)),)
MUON_LOADER_FLAGS := -Wl,-install_name,@rpath/$(notdir $(OUTPUT)) -Wl,-rpath,@loader_path
endif
.PHONY: all muon-plugin-rebuild
all: $(OUTPUT)
# This minimal single-command build also observes changed headers and flags.
# Projects needing incremental object builds can supply their own build system.
$(OUTPUT): $(SOURCES) muon-plugin-rebuild
	@mkdir -p "$(dir $(OUTPUT))"
	$(MUON_COMPILER) -std=$(MUON_STANDARD) -Wall -Wextra -Wpedantic -Werror $(CPPFLAGS) $(CFLAGS) $(CXXFLAGS) $(MUON_CFLAGS) -shared $(SOURCES) -o "$@" $(LDFLAGS) $(MUON_LOADER_FLAGS) $(MUON_LIBS) $(LDLIBS)
