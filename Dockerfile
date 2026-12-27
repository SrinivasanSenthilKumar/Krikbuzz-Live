FROM python:3.12-slim AS model
RUN pip install --no-cache-dir huggingface-hub && HF_HUB_DISABLE_XET=1 python -c "from huggingface_hub import hf_hub_download; import shutil; shutil.copyfile(hf_hub_download('bartowski/SmolLM2-135M-Instruct-GGUF','SmolLM2-135M-Instruct-Q4_K_M.gguf'),'/model.gguf')"
FROM python:3.12-slim AS wheels
RUN apt-get update && apt-get install -y --no-install-recommends build-essential
RUN CMAKE_BUILD_PARALLEL_LEVEL=2 CMAKE_ARGS="-DGGML_NATIVE=OFF -DGGML_AVX512=OFF -DGGML_OPENMP=OFF" pip wheel --wheel-dir /wheels llama-cpp-python==0.3.16
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir -r requirements.txt && mkdir /data && chown 10001 /data
COPY --from=wheels /wheels /wheels
RUN pip install --no-index --find-links=/wheels llama-cpp-python==0.3.16
COPY --from=model /model.gguf /model.gguf
COPY server.py .
COPY web web
ENV DB=/data/live.db PORT=8000 LOCAL_MODEL=/model.gguf OPENBLAS_NUM_THREADS=1
USER 10001
EXPOSE 8000
CMD ["python", "-u", "server.py"]
