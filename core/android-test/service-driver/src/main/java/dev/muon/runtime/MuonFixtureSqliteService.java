package dev.muon.runtime;

/** Owns the independent native SQLite example in the service process. */
public final class MuonFixtureSqliteService extends MuonNativeService {
    @Override protected String serviceId() { return "sqliteNative"; }
}
