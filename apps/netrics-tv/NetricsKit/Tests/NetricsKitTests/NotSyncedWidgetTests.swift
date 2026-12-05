import Foundation
import Testing

@testable import NetricsKit

// The "not synced" note beyond a measure tile (#1023): items, state and
// rows widgets carry the source warnings of their query (`warnings`), and
// say "Not synced. Showing earlier data." for a dataset turned off on its
// connection. The field is optional and decoded leniently: older servers
// send none, newer codes are ignored, a damaged value never drops the
// widget.

private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
    try JSONDecoder().decode(type, from: Data(json.utf8))
}

private let itemsJSON = #"{"status": "ok", "items": [{"title": "a", "subtitle": null, "time": null, "imageId": null}]"#
private let stateJSON =
    #"{"status": "ok", "items": [{"name": "api", "state": "down", "rolledBack": false, "changedAt": null}], "total": 1"#
private let rowsJSON =
    #"{"status": "ok", "columns": [{"id": "n", "name": "N", "type": "string", "format": null}], "#
    + #""rows": [{"cells": {"n": {"value": "a", "type": "string", "status": "ok"}}}], "totalRows": 1, "distinct": false"#

@Suite struct NotSyncedWidgetTests {
    static let en = "Not synced. Showing earlier data."
    static let de = "Nicht synchronisiert. Zeigt frühere Daten."

    @Test func itemsSayNotSynced() throws {
        let off = try decode(ItemsWidgetData.self, itemsJSON + #", "warnings": ["data_source_not_synced", "later"]}"#)
        #expect(off.warnings == ["data_source_not_synced", "later"])
        #expect(off.notSyncedLine(language: .en) == Self.en)
        #expect(off.notSyncedLine(language: .de) == Self.de)
        let plain = try decode(ItemsWidgetData.self, itemsJSON + "}")
        #expect(plain.warnings.isEmpty)
        #expect(plain.notSyncedLine(language: .en) == nil)
        // A value of another shape is ignored, not the widget.
        let damaged = try decode(ItemsWidgetData.self, itemsJSON + #", "warnings": 5}"#)
        #expect(damaged.items.count == 1 && damaged.warnings.isEmpty)
        // The offline cache keeps it.
        let cached = try decode(ItemsWidgetData.self, String(decoding: try JSONEncoder().encode(off), as: UTF8.self))
        #expect(cached == off)
    }

    @Test func stateSaysNotSynced() throws {
        let off = try decode(StateWidgetData.self, stateJSON + #", "warnings": ["data_source_not_synced"]}"#)
        #expect(off.notSyncedLine(language: .en) == Self.en)
        #expect(off.notSyncedLine(language: .de) == Self.de)
        let plain = try decode(StateWidgetData.self, stateJSON + #", "warnings": ["something_new"]}"#)
        #expect(plain.notSyncedLine(language: .en) == nil)
        let cached = try decode(StateWidgetData.self, String(decoding: try JSONEncoder().encode(off), as: UTF8.self))
        #expect(cached == off)
    }

    @Test func rowsSayNotSyncedInTheirFooter() throws {
        let off = try decode(RowsWidgetData.self, rowsJSON + #", "warnings": ["data_source_not_synced"]}"#)
        #expect(off.notSyncedLine(language: .de) == Self.de)
        #expect(off.footerLines(language: .en).compactMap { $0 } == [Self.en])
        let plain = try decode(RowsWidgetData.self, rowsJSON + "}")
        #expect(plain.footerLines(language: .en).compactMap { $0 }.isEmpty)
        // A failed query shows its error state, no note.
        var failed = off
        failed.status = .outage
        #expect(failed.notSyncedLine(language: .en) == nil)
        let cached = try decode(RowsWidgetData.self, String(decoding: try JSONEncoder().encode(off), as: UTF8.self))
        #expect(cached == off)
        let none = String(decoding: try JSONEncoder().encode(plain), as: UTF8.self)
        #expect(!none.contains("warnings"))
    }

    @Test func stateListGivesUpARowForTheLine() {
        // A full list: the line takes one row's room, as statusLayout does
        // in the TypeScript (#1023).
        let plain = StudioLayout.statusLayout(label: "Services", width: 600, height: 400)
        let noted = StudioLayout.statusLayout(label: "Services", width: 600, height: 400, noticeLines: 1)
        #expect(StudioLayout.statusNoticeHeight() == 8 + 28 * 1.15)
        let exact = Int(((400 - plain.headHeight - plain.footerHeight - StudioLayout.statusNoticeHeight()) / plain.rowPitch).rounded(.down))
        #expect(noted.rowCapacity == exact)
    }
}
