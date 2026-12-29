FROM public.ecr.aws/lambda/python:3.12
RUN pip install --no-cache-dir numpy==2.3.5
COPY config ${LAMBDA_TASK_ROOT}/config
COPY cloud ${LAMBDA_TASK_ROOT}/cloud
COPY hydraulic ${LAMBDA_TASK_ROOT}/hydraulic
COPY verify.py ${LAMBDA_TASK_ROOT}/verify.py
RUN PYTHONPATH=${LAMBDA_TASK_ROOT} python -m hydraulic.pack hydraulic/weights
RUN chmod -R a+rX config cloud hydraulic verify.py
RUN PYTHONPATH=${LAMBDA_TASK_ROOT} python verify.py hydraulic/weights
CMD ["cloud.lambdas.app.predict"]
