export function dataErrorCodeKey(code: string) {
  // Time grains (#838), before the patterns their codes would also match.
  if (
    code === "dashboard_measure_grain_unsupported" ||
    code === "model_group_grain_window_unsupported"
  )
    return "grainUnsupported";
  if (
    code === "dashboard_measure_grain_invalid" ||
    /^model_group_grain_(invalid|not_grouped|not_temporal)$/.test(code)
  )
    return "grainInvalid";
  if (code === "preparation_format_type_invalid") return "formatType";
  if (code === "dashboard_interaction_grain_unsupported")
    return "interactionGrain";
  if (/measure_scope_required|measure_grain_invalid/.test(code)) return "scope";
  if (code === "model_filter_label_several_values") return "labelSeveral";
  if (/dimension_label/.test(code)) return "label";
  if (code === "data_publication_not_found") return "history";
  if (code === "data_dependency_version_conflict") return "pinConflict";
  if (/data_(source|schema)_not_found/.test(code)) return "unavailable";
  if (code === "version_conflict") return "conflict";
  if (/cardinality|not_unique|identity_conflict/.test(code))
    return "cardinality";
  if (code === "model_window_time_range_required") return "windowRange";
  if (code === "dashboard_measure_window_range_required")
    return "windowRangeDefault";
  if (code === "dashboard_filter_window_unsupported") return "windowFilterMode";
  if (code === "dashboard_measure_period_unsupported")
    return "periodUnsupported";
  if (code === "model_window_time_grouping_required") return "windowGrouping";
  if (/model_window_time_(filter_unsupported|dimension_conflict)/.test(code))
    return "windowFilter";
  if (/model_window_/.test(code)) return "window";
  if (/quota|limit|budget|capacity/.test(code)) return "limit";
  if (code === "data_source_pending") return "pending";
  if (code === "data_source_not_synced") return "notSynced";
  if (/expired|replay_unavailable|history_unavailable/.test(code))
    return "expired";
  if (/not_published/.test(code)) return "unpublished";
  if (/^dashboard_interaction_/.test(code)) return "interaction";
  if (/cycle|ambiguous_path/.test(code)) return "cycle";
  if (/incompatible_dimension|relationship_path|filter/.test(code))
    return "filter";
  if (code === "expression_numeric_required") return "numeric";
  if (code === "data_currency_unit_required") return "currencyUnit";
  if (/unit|currency|numeric|type_mismatch|explicit.*cast/.test(code))
    return "units";
  if (/field.*(missing|not_found|changed)|schema_changed/.test(code))
    return "field";
  if (code === "builder_incomplete") return "builderIncomplete";
  if (/formula|expression/.test(code)) return "formula";
  if (/invalid|exists|snapshot_required|key_taken/.test(code)) return "invalid";
  return "generic";
}
