FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN groupadd --gid 10002 kubedeploy-agent \
    && useradd --uid 10002 --gid 10002 --shell /usr/sbin/nologin --create-home kubedeploy-agent

COPY requirements.txt .
RUN pip install --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

COPY kubedeploy_agent ./kubedeploy_agent

RUN chown -R kubedeploy-agent:kubedeploy-agent /app

USER 10002:10002

CMD ["python", "-m", "kubedeploy_agent.runner"]
