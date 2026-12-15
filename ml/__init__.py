"""Features, schedule matching, inference, alert patterns and route view: the only interface to the ML code."""

from ml.explain import empty_explanation, explain, factors
from ml.features import (
    DATASET, EPOCH, METRES_PER_DEGREE, NS_PER_SECOND, POINT_COLUMNS, POINT_FILES, WINDOW_S, MotionFeatures,
    TelemetrySample, build_features, format_timestamp_ns, iter_feature_rows, parse_timestamp_ns,
    segment_features,
)
from ml.inference import checked_evaluation, load_live_models, predict, read_models
from ml.matching import (
    DEFAULT_RADIUS_M, MAX_PASS_AGE_S, TRACK_RETENTION_NS, Fix, LiveMatcher,
    Stop, deviation_features, detect_passes, iter_model_rows, load_fixes, load_schedule, load_units,
)
from ml.models import (
    DELAY_THRESHOLD_S, LIVE_MODEL_PATH, LIVE_PROBABILITY_MODEL_PATH, MODEL_PATH, PROBABILITY_MODEL_PATH,
    feature_value,
    is_alert, predict_delay, predict_probability,
)
from ml.route import route_view
from ml.whatif import INPUTS, what_if
