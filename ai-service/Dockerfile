FROM python:3.12-slim
WORKDIR /service
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY model.py .
RUN python model.py
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false
COPY requirements-search.txt .
RUN pip install --no-cache-dir -r requirements-search.txt
COPY retrieval.py ./
RUN python retrieval.py
COPY *.py ./
USER 65534
CMD ["uvicorn","app:api","--host","0.0.0.0","--port","8000","--no-access-log"]
