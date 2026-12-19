FROM public.ecr.aws/lambda/python:3.12
RUN pip install --no-cache-dir numpy==2.3.5 onnxruntime==1.32.0 pandas==2.2.3
COPY config ${LAMBDA_TASK_ROOT}/config
COPY cloud ${LAMBDA_TASK_ROOT}/cloud
COPY ml ${LAMBDA_TASK_ROOT}/ml
CMD ["cloud.lambdas.app.predict"]
