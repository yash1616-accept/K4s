from functools import lru_cache

from kubernetes import client, config

from app.core.config import settings


@lru_cache(maxsize=1)
def get_api_client():
    if settings.k8s_in_cluster:
        config.load_incluster_config()
    else:
        config.load_kube_config(
            config_file=settings.k8s_kubeconfig_path,
            context=settings.k8s_context,
        )

    return client.ApiClient()


def get_core_api():
    return client.CoreV1Api(get_api_client())


def get_apps_api():
    return client.AppsV1Api(get_api_client())


def get_autoscaling_api():
    return client.AutoscalingV2Api(get_api_client())


def get_custom_objects_api():
    return client.CustomObjectsApi(get_api_client())
