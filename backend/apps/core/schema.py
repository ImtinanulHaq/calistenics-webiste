from drf_spectacular.openapi import AutoSchema


class RouteSchema(AutoSchema):
    def get_operation_id(self):
        return (
            self.method.lower()
            + "_"
            + "_".join(
                x.strip("{}") for x in self.path.strip("/").split("/")[2:]
            ).replace("-", "_")
        )
