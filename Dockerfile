FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir /data && chown 10001 /data
COPY server.py .
COPY web web
ENV DB=/data/live.db PORT=8000
USER 10001
EXPOSE 8000
CMD ["python", "-u", "server.py"]
