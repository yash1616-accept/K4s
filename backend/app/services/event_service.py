from app.core.config import settings
from app.core.kubernetes import get_core_api


def list_events():

    api = get_core_api()

    response = api.list_namespaced_event(
        namespace=settings.k8s_namespace,
        _request_timeout=10
    )

    events = []

    for event in response.items:

        timestamp = (
            event.last_timestamp
            or event.event_time
            or event.metadata.creation_timestamp
        )

        events.append({
            "type": event.type,
            "reason": event.reason,
            "message": event.message,
            "count": event.count or 1,
            "resource": {
                "kind": event.involved_object.kind,
                "name": event.involved_object.name
            },
            "timestamp": timestamp
        })

    events.sort(
        key=lambda event: (
            event["timestamp"].timestamp()
            if event["timestamp"] else 0
        ),
        reverse=True
    )

    return {
        "total": len(events),
        "events": events
    }